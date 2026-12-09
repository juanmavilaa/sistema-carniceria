import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Facturador } from './Facturador.js';
import { AMBIENTES, ErrorArca, obtenerTicket } from './arca/wsaa.js';
import { ClienteWsfe, pesosArca } from './arca/wsfe.js';
import { claseDeTipo, ParametrosArca } from './arca/parametros.js';
import { urlQr } from './arca/qr.js';

/** Códigos de ARCA del tipo de documento del receptor (tabla fija de DocTipo). */
const TIPO_DOCUMENTO = { CUIT: 80, DNI: 96, CF: 99 };
/** La condición frente al IVA del receptor (RG 5616) NO se fija acá: su número sale de FEParamGetCondicionIvaReceptor. */
const CONDICION_POR_DEFECTO = 'consumidor_final';
const CONDICIONES_CONOCIDAS = new Set([
  'consumidor_final',
  'monotributo',
  'responsable_inscripto',
  'exento',
  'no_alcanzado',
]);

/** Tipos de comprobante que llevan el IVA discriminado (A y B); los C no. */
const CON_IVA = new Set([1, 2, 3, 6, 7, 8]);
/** Alícuota única (versión anterior del sistema): código de ARCA según el porcentaje en puntos básicos (2100 = 21 %). */
const ID_ALICUOTA = { 0: 3, 250: 9, 500: 8, 1050: 4, 2100: 5, 2700: 6 };
const NUMERACION_INCORRECTA = 10016;
const compacta = (fecha) => fecha.replaceAll('-', '');
const conGuiones = (f) => (f && f.length === 8 ? `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6)}` : f);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Documento (en código de ARCA) y condición frente al IVA del receptor (como clave: se traduce con la tabla de ARCA). */
export function receptorDe(s) {
  const r = s.receptor ?? { tipo_doc: 'CF' };
  const docTipo = TIPO_DOCUMENTO[r.tipo_doc] ?? TIPO_DOCUMENTO.CF;
  const docNro = docTipo === TIPO_DOCUMENTO.CF ? '0' : String(r.nro_doc ?? '').replace(/\D/g, '');
  const condicion = CONDICIONES_CONOCIDAS.has(r.condicion_iva) ? r.condicion_iva : CONDICION_POR_DEFECTO;
  return { docTipo, docNro, condicion };
}

/**
 * XML de <FECAEDetRequest>; el orden de los campos es el del esquema de ARCA.
 * Para A y B usa `iva_detalle` (una línea por alícuota) más los importes no gravado y exento; los C no discriminan IVA.
 * ImpTotal = ImpTotConc + ImpNeto + ImpOpEx + ImpTrib + ImpIVA, y tiene que cerrar al centavo.
 */
export function construirDetalle(s, numero, { cuit, condicionId }) {
  const { docTipo, docNro } = receptorDe(s);
  const conIva = CON_IVA.has(s.tipo_comprobante);
  const lineasIva = !conIva
    ? []
    : (s.iva_detalle ??
      (() => {
        const id = ID_ALICUOTA[s.alicuota_iva ?? 2100];
        if (!id) throw new ErrorArca('La alícuota de IVA configurada no es una de las que admite ARCA.');
        return [{ id, base: s.importe_neto, importe: s.importe_iva }];
      })());
  const noGravado = conIva ? (s.importe_no_gravado ?? 0) : 0;
  const exento = conIva ? (s.importe_exento ?? 0) : 0;
  const neto = conIva ? s.importe_neto : s.importe_total;
  const iva = conIva ? s.importe_iva : 0;
  if (noGravado + neto + exento + iva !== s.importe_total)
    throw new ErrorArca(
      'Los importes del comprobante no cierran: el neto, el IVA y los conceptos no gravados no suman el total.',
    );
  let xml =
    `<ar:Concepto>${s.concepto ?? 1}</ar:Concepto><ar:DocTipo>${docTipo}</ar:DocTipo><ar:DocNro>${docNro}</ar:DocNro>` +
    `<ar:CbteDesde>${numero}</ar:CbteDesde><ar:CbteHasta>${numero}</ar:CbteHasta><ar:CbteFch>${compacta(s.fecha)}</ar:CbteFch>` +
    `<ar:ImpTotal>${pesosArca(s.importe_total)}</ar:ImpTotal><ar:ImpTotConc>${pesosArca(noGravado)}</ar:ImpTotConc>` +
    `<ar:ImpNeto>${pesosArca(neto)}</ar:ImpNeto><ar:ImpOpEx>${pesosArca(exento)}</ar:ImpOpEx>` +
    `<ar:ImpTrib>0.00</ar:ImpTrib><ar:ImpIVA>${pesosArca(iva)}</ar:ImpIVA>` +
    `<ar:MonId>PES</ar:MonId><ar:MonCotiz>1</ar:MonCotiz><ar:CondicionIVAReceptorId>${condicionId}</ar:CondicionIVAReceptorId>`;
  const asociado = s.comprobante_asociado;
  if (asociado) {
    xml +=
      `<ar:CbtesAsoc><ar:CbteAsoc><ar:Tipo>${asociado.tipo_comprobante}</ar:Tipo><ar:PtoVta>${asociado.punto_venta}</ar:PtoVta>` +
      `<ar:Nro>${asociado.numero}</ar:Nro><ar:Cuit>${cuit}</ar:Cuit>` +
      (asociado.fecha ? `<ar:CbteFch>${compacta(asociado.fecha)}</ar:CbteFch>` : '') +
      '</ar:CbteAsoc></ar:CbtesAsoc>';
  }
  if (lineasIva.length) {
    xml +=
      '<ar:Iva>' +
      lineasIva
        .map(
          (a) =>
            `<ar:AlicIva><ar:Id>${a.id}</ar:Id><ar:BaseImp>${pesosArca(a.base)}</ar:BaseImp><ar:Importe>${pesosArca(a.importe)}</ar:Importe></ar:AlicIva>`,
        )
        .join('') +
      '</ar:Iva>';
  }
  return { xml, docTipo, docNro };
}
// Las emisiones se hacen de a una: dos al mismo tiempo pedirían el mismo número de comprobante.
let colaDeEmision = Promise.resolve();
const enCola = (tarea) => {
  const resultado = colaDeEmision.then(tarea, tarea);
  colaDeEmision = resultado.catch(() => {});
  return resultado;
};

/**
 * Facturador real contra ARCA (ex AFIP): autenticación WSAA y factura electrónica WSFEv1.
 * Ver docs/ARCA.md. Emite Factura C / Nota de crédito C (Monotributo) y también A y B.
 */
export class FacturadorArca extends Facturador {
  /**
   * @param {{ cuit: string, puntoVenta: number, ambiente: 'homologacion'|'produccion', rutaCertificado: string,
   *           rutaClave: string, llamar?: typeof fetch, esperaConsulta?: number }} opciones
   */
  constructor(opciones) {
    super();
    this.opciones = opciones;
    this.entorno = AMBIENTES[opciones.ambiente] ?? AMBIENTES.homologacion;
    const carpeta = dirname(opciones.rutaCertificado);
    this.rutaTicket = join(carpeta, `ta-${opciones.ambiente}.json`);
    this.rutaPendiente = join(carpeta, `emision-pendiente-${opciones.ambiente}.json`);
  }

  get nombre() {
    return `ARCA (${this.entorno.nombre})`;
  }

  #ticket() {
    const o = this.opciones;
    if (o.ticket) return o.ticket(); // (pruebas) ticket de acceso entregado desde afuera
    return obtenerTicket({
      ambiente: o.ambiente,
      rutaCertificado: o.rutaCertificado,
      rutaClave: o.rutaClave,
      rutaCache: this.rutaTicket,
      llamar: o.llamar,
    });
  }

  #cliente() {
    const o = this.opciones;
    if (!/^\d{11}$/.test(String(o.cuit ?? '')))
      throw new ErrorArca('Falta cargar el CUIT del comercio (11 números).');
    return new ClienteWsfe({
      url: this.entorno.wsfe,
      cuit: o.cuit,
      ticket: () => this.#ticket(),
      llamar: o.llamar,
    });
  }

  async estado() {
    try {
      const cliente = this.#cliente();
      const d = await cliente.dummy();
      const bien = [d.app, d.db, d.auth].every((x) => x === 'OK');
      const hora = Date.parse(cliente.fechaServidor ?? '');
      return {
        disponible: bien,
        modo: 'arca',
        desfase_segundos: Number.isNaN(hora) ? 0 : (Date.now() - hora) / 1000,
        mensaje: bien
          ? `Conectado con ARCA (${this.entorno.nombre}).`
          : `ARCA informa problemas en sus servidores (${this.entorno.nombre}). Probá más tarde.`,
      };
    } catch (e) {
      return { disponible: false, modo: 'arca', mensaje: e.message };
    }
  }

  async ultimoComprobante(puntoVenta, tipoComprobante) {
    return this.#cliente().ultimoAutorizado(puntoVenta, tipoComprobante);
  }

  /**
   * Prueba toda la conexión sin emitir nada: autenticación, servidores, punto de venta y tipos de comprobante habilitados.
   * Devuelve una lista de { paso, ok, detalle } para mostrar en pantalla.
   */
  async diagnostico({ puntoVenta, tipos = [11, 13] }) {
    const pasos = [];
    const registrar = (paso, ok, detalle) => pasos.push({ paso, ok, detalle });
    const cliente = this.#cliente();
    try {
      await this.#ticket();
      registrar('Autenticación con ARCA (certificado y clave)', true, `Ambiente: ${this.entorno.nombre}.`);
    } catch (e) {
      registrar('Autenticación con ARCA (certificado y clave)', false, e.message);
      return pasos;
    }
    try {
      const d = await cliente.dummy();
      registrar(
        'Servidores de ARCA',
        [d.app, d.db, d.auth].every((x) => x === 'OK'),
        `App ${d.app}, base ${d.db}, autenticación ${d.auth}.`,
      );
    } catch (e) {
      registrar('Servidores de ARCA', false, e.message);
    }
    try {
      const puntos = await cliente.puntosVenta();
      const pv = puntos.find((p) => p.numero === puntoVenta);
      registrar(
        `Punto de venta ${puntoVenta} habilitado para web services`,
        Boolean(pv && !pv.bloqueado && !pv.baja),
        pv
          ? pv.bloqueado || pv.baja
            ? 'El punto de venta está bloqueado o dado de baja.'
            : `Sistema de emisión: ${pv.emision}.`
          : `ARCA no lo tiene como punto de venta de web services. Los que tiene habilitados: ${puntos.map((p) => p.numero).join(', ') || 'ninguno'}. Hay que darlo de alta en "Administración de puntos de venta y domicilios" con el sistema "Factura Electrónica - Monotributo - Web Services".`,
      );
    } catch (e) {
      registrar(`Punto de venta ${puntoVenta} habilitado para web services`, false, e.message);
    }
    try {
      const habilitados = new Set((await cliente.tiposComprobante()).map((t) => t.id));
      for (const t of tipos) {
        registrar(
          `Tipo de comprobante ${t} habilitado`,
          habilitados.has(t),
          habilitados.has(t) ? 'Habilitado.' : 'ARCA no lo habilita para este contribuyente.',
        );
      }
    } catch (e) {
      registrar('Tipos de comprobante habilitados', false, e.message);
    }
    // Numeración de cada tipo: también comprueba que el punto de venta se pueda usar con ese tipo de comprobante.
    for (const t of tipos) {
      try {
        const n = await cliente.ultimoAutorizado(puntoVenta, t);
        registrar(
          `Numeración del tipo ${t}`,
          true,
          `Último comprobante autorizado: N° ${n}. El próximo será el ${n + 1}.`,
        );
      } catch (e) {
        registrar(`Numeración del tipo ${t}`, false, e.message);
      }
    }
    return pasos;
  }

  // ------------------------------------------------------------------ Emisión

  /** Tablas de parámetros de ARCA (condición del receptor, alícuotas), con caché en disco. */
  #parametros(cliente) {
    this.parametrosArca ??= new ParametrosArca({
      cliente,
      rutaCache: join(dirname(this.opciones.rutaCertificado), `parametros-${this.opciones.ambiente}.json`),
    });
    this.parametrosArca.cliente = cliente;
    return this.parametrosArca;
  }

  /** Detalle del pedido de CAE, con la condición del receptor traducida con FEParamGetCondicionIvaReceptor. */
  async #detalle(cliente, s, numero) {
    const { condicion } = receptorDe(s);
    const clase = claseDeTipo(s.tipo_comprobante);
    if (!clase) throw new ErrorArca(`El tipo de comprobante ${s.tipo_comprobante} no está soportado.`);
    const condicionId = await this.#parametros(cliente).condicionId(condicion, clase);
    return construirDetalle(s, numero, { cuit: this.opciones.cuit, condicionId });
  }
  /** Arma el resultado que espera el sistema a partir de lo que informó ARCA. */
  #resultado(s, { numero, cae, caeVencimiento, docTipo, docNro, respuesta, solicitud = null }) {
    return {
      solicitud,
      numero,
      cae,
      cae_vencimiento: conGuiones(caeVencimiento),
      qr_datos: urlQr({
        fecha: s.fecha,
        cuit: this.opciones.cuit,
        puntoVenta: s.punto_venta,
        tipoComprobante: s.tipo_comprobante,
        numero,
        importe: s.importe_total,
        tipoDocReceptor: docTipo,
        nroDocReceptor: docNro,
        cae,
      }),
      simulado: false,
      respuesta: { ambiente: this.opciones.ambiente, ...respuesta },
    };
  }

  // Si la respuesta de ARCA se pierde (corte de internet) no se sabe si el comprobante quedó emitido.
  // Se anota la solicitud para comprobarlo antes de emitir otro y no duplicar la factura.
  #anotarPendiente(datos) {
    mkdirSync(dirname(this.rutaPendiente), { recursive: true });
    writeFileSync(this.rutaPendiente, JSON.stringify(datos));
  }

  #leerPendiente() {
    try {
      return existsSync(this.rutaPendiente) ? JSON.parse(readFileSync(this.rutaPendiente, 'utf8')) : null;
    } catch {
      return null;
    }
  }

  #borrarPendiente() {
    rmSync(this.rutaPendiente, { force: true });
  }

  /** Comprueba si una emisión dudosa llegó a autorizarse. Devuelve los datos de ARCA o null si no existe. */
  async #verificar(cliente, p) {
    const real = await cliente.consultar(p.puntoVenta, p.tipo, p.numero);
    if (
      real?.resultado === 'A' &&
      real.cae &&
      Math.round(real.importeTotal * 100) === p.importe &&
      real.fecha === compacta(p.fecha)
    ) {
      return real;
    }
    return null;
  }

  async #emitir(s) {
    const cliente = this.#cliente();
    const clave = {
      tipo: s.tipo_comprobante,
      puntoVenta: s.punto_venta,
      importe: s.importe_total,
      fecha: s.fecha,
    };

    // ¿Quedó una emisión dudosa de un intento anterior? Si ARCA la autorizó, se recupera en lugar de emitir otra.
    const pendiente = this.#leerPendiente();
    if (pendiente) {
      const real = await this.#verificar(cliente, pendiente);
      this.#borrarPendiente();
      const mismaSolicitud =
        pendiente.tipo === clave.tipo &&
        pendiente.puntoVenta === clave.puntoVenta &&
        pendiente.importe === clave.importe &&
        pendiente.fecha === clave.fecha &&
        pendiente.asociado === (s.comprobante_asociado?.numero ?? null) &&
        pendiente.docNro === receptorDe(s).docNro;
      if (real && mismaSolicitud) {
        return this.#resultado(s, {
          numero: pendiente.numero,
          cae: real.cae,
          caeVencimiento: real.caeVencimiento,
          docTipo: pendiente.docTipo,
          docNro: pendiente.docNro,
          respuesta: { resultado: 'A', recuperado: true },
        });
      }
    }

    for (let intento = 1; intento <= 2; intento++) {
      const numero = (await cliente.ultimoAutorizado(s.punto_venta, s.tipo_comprobante)) + 1;
      const { xml, docTipo, docNro } = await this.#detalle(cliente, s, numero);
      let r;
      try {
        r = await cliente.solicitar({ puntoVenta: s.punto_venta, tipo: s.tipo_comprobante, detalle: xml });
      } catch (e) {
        if (!(e instanceof ErrorArca) || !e.red) throw e;
        // Sin respuesta: se comprueba si ARCA lo autorizó igual.
        const datos = { ...clave, numero, docTipo, docNro, asociado: s.comprobante_asociado?.numero ?? null };
        this.#anotarPendiente(datos);
        await dormir(this.opciones.esperaConsulta ?? 3000);
        let real;
        try {
          real = await this.#verificar(cliente, datos);
        } catch {
          throw new ErrorArca(
            'No se pudo confirmar con ARCA si el comprobante quedó emitido. Reintentá en unos minutos: el sistema lo verifica antes de emitir otro.',
            { red: true },
          );
        }
        this.#borrarPendiente();
        if (!real) throw e;
        return this.#resultado(s, {
          numero,
          cae: real.cae,
          caeVencimiento: real.caeVencimiento,
          docTipo,
          docNro,
          respuesta: { resultado: 'A', recuperado: true },
        });
      }

      if (r.resultado === 'A' && r.cae) {
        return this.#resultado(s, {
          numero,
          cae: r.cae,
          caeVencimiento: r.caeVencimiento,
          docTipo,
          docNro,
          respuesta: {
            resultado: 'A',
            observaciones: r.observaciones,
            eventos: r.eventos,
            fecha_proceso: r.fechaProceso,
          },
          solicitud: xml,
        });
      }
      const motivos = [...r.errores, ...r.observaciones];
      if (intento === 1 && motivos.some((m) => m.codigo === NUMERACION_INCORRECTA)) continue; // otro puesto emitió en el medio
      const texto = motivos.map((m) => `${m.mensaje} (código ${m.codigo})`).join(' · ');
      throw new ErrorArca(`ARCA no autorizó el comprobante: ${texto || 'sin detalle'}.`, {
        codigo: motivos[0]?.codigo ?? null,
      });
    }
    throw new ErrorArca('ARCA no autorizó el comprobante por un problema de numeración. Probá de nuevo.');
  }

  emitirComprobante(solicitud) {
    return enCola(() => this.#emitir(solicitud));
  }

  async emitirNotaCredito(solicitud) {
    if (!solicitud.comprobante_asociado)
      throw new ErrorArca('La nota de crédito necesita el comprobante que anula.');
    return enCola(() => this.#emitir(solicitud));
  }
}
