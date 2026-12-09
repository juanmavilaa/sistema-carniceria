import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import * as repoVentas from '../repositorios/ventas.js';
import { ErrorNegocio, noEncontrado } from '../lib/errores.js';
import {
  crearFacturador,
  FacturacionNoConfigurada,
  NOMBRES_COMPROBANTE,
  TIPOS_COMPROBANTE,
} from '../facturacion/index.js';
import { ErrorArca } from '../facturacion/arca/wsaa.js';
import {
  ALICUOTA_IMPORTE_MANUAL,
  ALICUOTA_POR_DEFECTO,
  alicuotaValida,
  calcularComprobante,
  ErrorReceptor,
  letraParaReceptor,
  validarReceptorFiscal,
  agruparPorAlicuota,
} from '../facturacion/iva.js';
import { formatearPesos } from '../compartido/dinero.js';

/**
 * Monto desde el cual los comprobantes a consumidor final deben identificar al comprador (DNI, CUIL/CUIT o pasaporte):
 * $ 10.000.000 (RG 5700/2025, mantenido por la RG 5824/2026). Se puede cambiar en Configuración si la norma se actualiza.
 */
export const UMBRAL_IDENTIFICACION_POR_DEFECTO = 1_000_000_000;

const TIPOS_RI = { factura: [1, 6], nota_credito: [3, 8] };
const TIPOS_A_VERIFICAR_RI = [1, 6, 3, 8];
const DESFASE_RELOJ_MAXIMO_S = 120;

/** Mensajes de ARCA más comunes explicados en criollo; el código original siempre se conserva al final. */
function explicarError(e) {
  const m = String(e?.message ?? e);
  const codigo = e?.codigo ?? /\(código (\d+)\)/.exec(m)?.[1] ?? null;
  const pistas = {
    10016:
      'La numeración no coincide con el próximo comprobante de ARCA (otro equipo pudo haber emitido en el medio).',
    11002: 'El punto de venta no está habilitado para facturar por web services en ARCA.',
  };
  const pista = pistas[codigo];
  return pista && !m.includes(pista) ? `${pista} Detalle de ARCA: ${m}` : m;
}

/** Orquesta la facturación electrónica de ventas a través del Facturador configurado. */
export function crearServicioFacturacion(ctx) {
  const db = () => ctx.db;
  const config = () => ctx.servicios.configuracion.obtener('facturacion');
  const carpetaCert = () => join(ctx.dataDir, 'cert');
  const enCurso = new Map(); // ventaId -> promesa (un solo comprobante por venta aunque se dispare dos veces)
  const reintentos = new Map(); // ventaId -> { fallos, proximo }
  let temporizador = null;

  const esRI = (c = config()) => c.condicion_fiscal === 'responsable_inscripto';
  /** Punto de venta vigente según la condición fiscal: el de Monotributo o el de Responsable Inscripto. */
  const puntoVentaVigente = (c = config()) => (esRI(c) ? c.punto_venta_ri : c.punto_venta);
  const ambienteDe = (c) => (c.modo === 'arca' ? c.ambiente : c.modo === 'simulado' ? 'simulado' : null);

  function facturador() {
    if (ctx.fabricaFacturador) return ctx.fabricaFacturador(config());
    return crearFacturador(config(), {
      ultimoNumero: (pv, tipo) => repoVentas.ultimoNumeroComprobante(db(), pv, tipo),
      hoy: () => ctx.hoy(),
      dataDir: ctx.dataDir,
    });
  }

  function estadoCertificados() {
    const info = (archivo) => {
      const ruta = join(carpetaCert(), archivo);
      if (!existsSync(ruta)) return { cargado: false };
      return { cargado: true, actualizado_en: statSync(ruta).mtime.toISOString() };
    };
    const certificado = info('certificado.crt');
    if (certificado.cargado) {
      // Los certificados de pruebas los emite la autoridad "Computadores Test"; los de producción, "Computadores".
      try {
        const x = new X509Certificate(readFileSync(join(carpetaCert(), 'certificado.crt'), 'utf8'));
        certificado.tipo = /Computadores Test/i.test(x.issuer) ? 'homologacion' : 'produccion';
        certificado.vence = new Date(x.validTo).toISOString();
      } catch {
        certificado.tipo = null;
      }
    }
    return { certificado, clave: info('clave.key') };
  }

  /** Estado general para mostrar en la UI. */
  async function estado() {
    const c = config();
    const est = await facturador().estado();
    const faltantes = [];
    const advertencias = [];
    if (!c.cuit) faltantes.push('CUIT del comercio');
    if (!puntoVentaVigente(c))
      faltantes.push(esRI(c) ? 'Punto de venta de Responsable Inscripto' : 'Punto de venta');
    const certs = estadoCertificados();
    if (c.modo === 'arca') {
      if (!certs.certificado.cargado) faltantes.push('Certificado digital');
      if (!certs.clave.cargado) faltantes.push('Clave privada');
      const tipo = certs.certificado.tipo;
      if (tipo && tipo !== c.ambiente) {
        advertencias.push(
          tipo === 'produccion'
            ? 'El certificado cargado es de PRODUCCIÓN, pero el ambiente elegido es homologación (pruebas): ARCA lo va a rechazar. Elegí el ambiente Producción.'
            : 'El certificado cargado es de HOMOLOGACIÓN (pruebas), pero el ambiente elegido es producción: ARCA lo va a rechazar. Elegí el ambiente Homologación o cargá el certificado de producción.',
        );
      }
      if (c.ambiente === 'homologacion') {
        advertencias.push('Ambiente de pruebas: los comprobantes NO tienen validez fiscal.');
      }
      if (certs.certificado.vence) {
        const dias = Math.floor(
          (new Date(certs.certificado.vence).getTime() - ctx.reloj().getTime()) / 86400000,
        );
        certs.certificado.dias_para_vencer = dias;
        if (dias < 30)
          advertencias.push(
            dias < 0
              ? 'El certificado digital está vencido: hay que generar uno nuevo en ARCA.'
              : `El certificado digital vence en ${dias} día(s): conviene renovarlo ya.`,
          );
      }
      if (Math.abs(est.desfase_segundos ?? 0) > DESFASE_RELOJ_MAXIMO_S)
        advertencias.push(
          'La hora de esta computadora no coincide con la de ARCA. Activá la hora automática de Windows: ARCA puede rechazar comprobantes.',
        );
    }
    const pendientes = repoVentas.contarPendientesFiscales(db());
    return { ...est, configuracion: c, faltantes, advertencias, certificados: certs, pendientes };
  }

  /** Guarda certificado o clave privada en /data/cert. Nunca se devuelven al frontend. */
  function guardarArchivo(tipo, contenido) {
    if (!['certificado', 'clave'].includes(tipo)) throw new ErrorNegocio('Tipo de archivo inválido.');
    const texto = String(contenido ?? '');
    if (!texto.includes('-----BEGIN')) {
      throw new ErrorNegocio(
        'El archivo no parece un certificado o clave en formato PEM (debe empezar con -----BEGIN).',
      );
    }
    if (texto.length > 20000) throw new ErrorNegocio('El archivo es demasiado grande.');
    mkdirSync(carpetaCert(), { recursive: true });
    writeFileSync(join(carpetaCert(), tipo === 'certificado' ? 'certificado.crt' : 'clave.key'), texto, {
      mode: 0o600,
    });
    ctx.servicios.auditoria.registrar('facturacion_archivo_cargado', { detalle: { tipo } });
    return estadoCertificados();
  }

  /**
   * Letra y tipo de comprobante según la condición fiscal del comercio y del receptor.
   * Monotributo: siempre C. Responsable Inscripto: A (inscripto o monotributista con CUIT) o B.
   */
  function tipoComprobante(clase, receptor) {
    const letra = letraParaReceptor(config().condicion_fiscal, receptor);
    return { letra, tipo: TIPOS_COMPROBANTE[clase][letra] };
  }

  /** Importes de un comprobante C (monotributo): sin IVA discriminado, igual que siempre. */
  const importesC = (total) => ({ importe_neto: total, importe_iva: 0 });

  /** Validación del receptor de una Factura C (monotributo): exactamente la de siempre. */
  function validarReceptorC(receptor, total) {
    const r = receptor ?? { tipo_doc: 'CF', nro_doc: null };
    if (r.tipo_doc === 'CUIT' && !/^\d{11}$/.test(String(r.nro_doc ?? '')))
      throw new ErrorNegocio('El CUIT del cliente debe tener 11 números.');
    if (r.tipo_doc === 'DNI' && !/^\d{7,8}$/.test(String(r.nro_doc ?? '')))
      throw new ErrorNegocio('El DNI del cliente debe tener 7 u 8 números.');
    const umbral = config().umbral_identificacion_b ?? UMBRAL_IDENTIFICACION_POR_DEFECTO;
    if (r.tipo_doc === 'CF' && total >= umbral) {
      throw new ErrorNegocio(
        `Las facturas de ${formatearPesos(umbral)} o más tienen que identificar al cliente (DNI o CUIT).`,
        { codigo: 'RECEPTOR_REQUERIDO' },
      );
    }
    return r;
  }

  function validarReceptorRI(letra, receptor, total) {
    try {
      return validarReceptorFiscal({
        letra,
        receptor,
        total,
        umbral: config().umbral_identificacion_b ?? UMBRAL_IDENTIFICACION_POR_DEFECTO,
      });
    } catch (e) {
      if (e instanceof ErrorReceptor) throw new ErrorNegocio(e.message, { codigo: e.codigo });
      throw e;
    }
  }

  /**
   * Lo que se factura de una venta: todo el total si se factura también el efectivo; si no, solo lo cobrado
   * con medios no efectivo (en un pago mixto, la parte en efectivo no se factura).
   */
  function montoAFacturar(venta, c) {
    if (c.facturar_todas) return venta.total;
    const noEfectivo = repoVentas
      .pagos(db(), venta.id)
      .filter((p) => !p.es_efectivo)
      .reduce((s, p) => s + p.monto, 0);
    return noEfectivo > 0 ? Math.min(noEfectivo, venta.total) : venta.total;
  }

  /** Ítems de la venta con su alícuota (la de la venta, o la del producto si es una venta anterior a la columna). */
  function itemsConAlicuota(ventaId) {
    const items = repoVentas.items(db(), ventaId);
    const deProductos = repoVentas.alicuotasDeProductos(
      db(),
      items.filter((i) => i.alicuota_iva == null && i.producto_id).map((i) => i.producto_id),
    );
    return items.map((i) => {
      const id =
        i.alicuota_iva ??
        deProductos.get(i.producto_id) ??
        (i.producto_id ? ALICUOTA_POR_DEFECTO : ALICUOTA_IMPORTE_MANUAL);
      return { ...i, alicuota_id: alicuotaValida(id) ? id : ALICUOTA_POR_DEFECTO };
    });
  }

  const autorizada = (ventaId) =>
    repoVentas
      .comprobantesDeVenta(db(), ventaId)
      .find((c) => c.clase === 'factura' && c.estado === 'autorizado') ?? null;

  /** Guarda al cliente (si se identificó con CUIT) para la próxima vez. Devuelve su id o null. */
  function recordarCliente(r) {
    if (
      r.tipo_doc !== 'CUIT' ||
      !r.nombre ||
      !['responsable_inscripto', 'monotributo'].includes(r.condicion_iva)
    )
      return null;
    try {
      return ctx.servicios.clientes.guardarPorCuit({
        cuit: r.nro_doc,
        razon_social: r.nombre,
        condicion_iva: r.condicion_iva,
      });
    } catch {
      return null;
    }
  }

  /**
   * Factura una venta. Si la facturación no está configurada, la venta queda "no facturada" y se informa.
   * Si ARCA falla, la venta queda en "error" y aparece en la cola de pendientes para reintentar.
   * Si se dispara dos veces a la vez para la misma venta, se emite un solo comprobante.
   */
  function facturarVenta(ventaId, receptor = null) {
    if (enCurso.has(ventaId)) return enCurso.get(ventaId);
    const promesa = facturar(ventaId, receptor).finally(() => enCurso.delete(ventaId));
    enCurso.set(ventaId, promesa);
    return promesa;
  }

  async function facturar(ventaId, receptor) {
    const venta = repoVentas.obtener(db(), ventaId);
    if (!venta) throw noEncontrado('la venta');
    if (venta.estado !== 'completada') throw new ErrorNegocio('No se puede facturar una venta anulada.');
    if (venta.estado_fiscal === 'facturada' || autorizada(ventaId))
      throw new ErrorNegocio('Esta venta ya está facturada.');
    const c = config(); // una sola lectura: si se activa el modo RI justo ahora, esta venta termina con una condición coherente
    const fac = facturador();
    if (c.modo === 'deshabilitado') {
      throw new ErrorNegocio('La facturación electrónica está pendiente de configuración.', {
        codigo: 'FACTURACION_NO_CONFIGURADA',
        estado: 409,
      });
    }
    const puntoVenta = puntoVentaVigente(c);
    if (!puntoVenta)
      throw new ErrorNegocio(
        esRI(c)
          ? 'Falta configurar el punto de venta de Responsable Inscripto.'
          : 'Falta configurar el punto de venta de facturación.',
        { estado: 409 },
      );
    const datosReceptor =
      receptor ??
      (venta.receptor_tipo_doc
        ? {
            tipo_doc: venta.receptor_tipo_doc,
            nro_doc: venta.receptor_nro_doc,
            nombre: venta.receptor_nombre,
            condicion_iva: venta.receptor_condicion_iva,
          }
        : null);
    const { letra, tipo } = tipoComprobante('factura', datosReceptor);
    const monto = montoAFacturar(venta, c);
    const conIva = letra !== 'C';
    const r = conIva
      ? validarReceptorRI(letra, datosReceptor, monto)
      : validarReceptorC(datosReceptor, monto);
    const calculo = conIva
      ? calcularComprobante({ items: itemsConAlicuota(ventaId), montoFacturar: monto })
      : null;
    const montos = conIva
      ? { importe_neto: calculo.importe_neto, importe_iva: calculo.importe_iva }
      : importesC(monto);
    const ambiente = ambienteDe(c);
    const comprobanteId = db().transaction(() => {
      repoVentas.actualizarReceptor(db(), ventaId, {
        receptor_tipo_doc: r.tipo_doc,
        receptor_nro_doc: r.nro_doc ?? null,
        receptor_nombre: r.nombre ?? null,
        receptor_condicion_iva: r.condicion_iva ?? null,
      });
      // Se descartan intentos fallidos anteriores para no duplicar.
      for (const anterior of repoVentas.comprobantesDeVenta(db(), ventaId)) {
        if (anterior.clase === 'factura' && anterior.estado !== 'autorizado')
          repoVentas.eliminarComprobante(db(), anterior.id);
      }
      repoVentas.actualizarEstadoFiscal(db(), ventaId, 'pendiente');
      return Number(
        repoVentas.insertarComprobante(db(), {
          venta_id: ventaId,
          clase: 'factura',
          tipo_comprobante: tipo,
          letra,
          punto_venta: puntoVenta,
          fecha_emision: ctx.hoy(),
          importe_total: monto,
          ...montos,
          receptor_tipo_doc: r.tipo_doc,
          receptor_nro_doc: r.nro_doc ?? null,
          receptor_nombre: r.nombre ?? null,
          receptor_condicion_iva: r.condicion_iva ?? null,
          creado_en: ctx.ahora(),
          ambiente,
          ...(conIva
            ? {
                iva_detalle: JSON.stringify(calculo.iva_detalle),
                items_detalle: JSON.stringify(calculo.items),
                importe_no_gravado: calculo.importe_no_gravado,
                importe_exento: calculo.importe_exento,
                cliente_id: recordarCliente(r),
              }
            : {}),
        }),
      );
    })();
    try {
      const res = await fac.emitirComprobante({
        tipo_comprobante: tipo,
        punto_venta: puntoVenta,
        fecha: ctx.hoy(),
        concepto: 1,
        importe_total: monto,
        ...montos,
        ...(conIva
          ? {
              iva_detalle: calculo.iva_detalle,
              importe_no_gravado: calculo.importe_no_gravado,
              importe_exento: calculo.importe_exento,
            }
          : { alicuota_iva: 0 }),
        receptor: {
          tipo_doc: r.tipo_doc,
          nro_doc: r.nro_doc ?? null,
          condicion_iva: r.condicion_iva ?? null,
        },
      });
      db().transaction(() => {
        repoVentas.autorizarComprobante(db(), comprobanteId, {
          numero: res.numero,
          cae: res.cae,
          cae_vencimiento: res.cae_vencimiento,
          qr_datos: res.qr_datos ?? null,
          simulado: res.simulado ? 1 : 0,
          respuesta: JSON.stringify(res.respuesta ?? null),
          solicitud: res.solicitud ?? null,
        });
        repoVentas.actualizarEstadoFiscal(db(), ventaId, 'facturada');
      })();
      reintentos.delete(ventaId);
      return { ok: true, venta: ctx.servicios.ventas.obtener(ventaId) };
    } catch (e) {
      if (e instanceof FacturacionNoConfigurada) {
        db().transaction(() => {
          repoVentas.eliminarComprobante(db(), comprobanteId);
          repoVentas.actualizarEstadoFiscal(db(), ventaId, 'no_facturada');
        })();
        throw new ErrorNegocio(e.message, { codigo: 'FACTURACION_NO_CONFIGURADA', estado: 409 });
      }
      const detalle = explicarError(e);
      const mensaje = `No se pudo facturar: ${detalle}`;
      // "rechazado": ARCA contestó que no. "error": no hubo respuesta o falló algo técnico (se reintenta solo).
      const rechazado = e instanceof ErrorArca && !e.red && e.codigo != null;
      db().transaction(() => {
        repoVentas.fallarComprobante(db(), comprobanteId, detalle, rechazado ? 'rechazado' : 'error');
        repoVentas.actualizarEstadoFiscal(db(), ventaId, 'error', mensaje);
      })();
      ctx.logger?.warn?.({ err: e, ventaId }, 'Error al facturar');
      return { ok: false, error: mensaje, venta: ctx.servicios.ventas.obtener(ventaId) };
    }
  }

  // ------------------------------------------------------------------ Notas de crédito

  const notasDe = (factura) =>
    repoVentas
      .comprobantesDeVenta(db(), factura.venta_id)
      .filter(
        (n) =>
          n.clase === 'nota_credito' && n.comprobante_asociado_id === factura.id && n.estado === 'autorizado',
      );

  const leerJson = (texto, defecto) => {
    try {
      return texto ? JSON.parse(texto) : defecto;
    } catch {
      return defecto;
    }
  };

  /** Ítems de la factura que todavía no tienen nota de crédito. */
  function itemsPendientesDeCredito(factura) {
    const items = leerJson(factura.items_detalle, []).map((it, idx) => ({ ...it, idx }));
    const acreditados = new Set(
      notasDe(factura).flatMap((n) => leerJson(n.items_detalle, []).map((it) => it.idx_origen)),
    );
    return items.filter((it) => !acreditados.has(it.idx));
  }

  /**
   * Emite la nota de crédito de una venta facturada: toda (lo que falte acreditar) o solo los ítems indicados
   * (`items` = posiciones de la factura). Lanza si no se puede. Devuelve null si no hay nada que acreditar.
   */
  async function emitirNotaCredito(ventaId, { items = null } = {}) {
    if (enCurso.has(`nc-${ventaId}`)) return enCurso.get(`nc-${ventaId}`);
    const promesa = notaCredito(ventaId, items).finally(() => enCurso.delete(`nc-${ventaId}`));
    enCurso.set(`nc-${ventaId}`, promesa);
    return promesa;
  }

  async function notaCredito(ventaId, itemsElegidos) {
    const venta = repoVentas.obtener(db(), ventaId);
    const factura = autorizada(ventaId);
    if (!factura) return null;
    const c = config();
    if (factura.letra === 'C' && esRI(c))
      throw new ErrorNegocio(
        'Esta venta tiene una Factura C emitida cuando el comercio era Monotributista. No se puede hacer una nota de crédito desde el sistema como Responsable Inscripto: consultalo con la contadora.',
        { codigo: 'NC_C_BLOQUEADA', estado: 409 },
      );
    if (factura.letra !== 'C' && !esRI(c))
      throw new ErrorNegocio(
        'Las notas de crédito A y B solo se emiten con el comercio como Responsable Inscripto.',
        { estado: 409 },
      );
    const fac = facturador();
    const tipo = TIPOS_COMPROBANTE.nota_credito[factura.letra];

    let montos;
    let extra;
    let detalleNota = null;
    if (factura.letra === 'C') {
      if (itemsElegidos) throw new ErrorNegocio('Las facturas C se anulan completas.', { estado: 409 });
      if (notasDe(factura).length) return null;
      montos = {
        importe_total: factura.importe_total,
        importe_neto: factura.importe_neto,
        importe_iva: factura.importe_iva,
      };
      extra = { alicuota_iva: 0 };
    } else {
      const pendientes = itemsPendientesDeCredito(factura);
      const elegidos = itemsElegidos ? pendientes.filter((it) => itemsElegidos.includes(it.idx)) : pendientes;
      if (itemsElegidos && elegidos.length !== new Set(itemsElegidos).size)
        throw new ErrorNegocio('Alguno de los ítems elegidos no existe o ya tiene nota de crédito.', {
          estado: 409,
        });
      if (!elegidos.length) return null;
      const g = agruparPorAlicuota(elegidos);
      montos = { importe_total: g.importe_total, importe_neto: g.importe_neto, importe_iva: g.importe_iva };
      extra = {
        iva_detalle: g.iva_detalle,
        importe_no_gravado: g.importe_no_gravado,
        importe_exento: g.importe_exento,
      };
      detalleNota = { ...g, items: elegidos.map((it) => ({ ...it, idx_origen: it.idx })) };
    }

    let res;
    try {
      res = await fac.emitirNotaCredito({
        tipo_comprobante: tipo,
        punto_venta: factura.punto_venta,
        fecha: ctx.hoy(),
        concepto: 1,
        ...montos,
        ...extra,
        receptor: {
          tipo_doc: factura.receptor_tipo_doc,
          nro_doc: factura.receptor_nro_doc,
          condicion_iva: factura.receptor_condicion_iva,
        },
        comprobante_asociado: {
          tipo_comprobante: factura.tipo_comprobante,
          punto_venta: factura.punto_venta,
          numero: factura.numero,
          fecha: factura.fecha_emision,
        },
      });
    } catch (e) {
      if (e instanceof FacturacionNoConfigurada)
        throw new ErrorNegocio(e.message, { codigo: 'FACTURACION_NO_CONFIGURADA', estado: 409 });
      throw new ErrorNegocio(
        `No se pudo emitir la nota de crédito: ${explicarError(e).replace(/\.$/, '')}. La venta NO se modificó.`,
        {
          estado: 502,
        },
      );
    }
    return db().transaction(() => {
      const id = Number(
        repoVentas.insertarComprobante(db(), {
          venta_id: ventaId,
          clase: 'nota_credito',
          tipo_comprobante: tipo,
          letra: factura.letra,
          punto_venta: factura.punto_venta,
          fecha_emision: ctx.hoy(),
          ...montos,
          receptor_tipo_doc: factura.receptor_tipo_doc,
          receptor_nro_doc: factura.receptor_nro_doc,
          receptor_nombre: factura.receptor_nombre,
          receptor_condicion_iva: factura.receptor_condicion_iva,
          comprobante_asociado_id: factura.id,
          creado_en: ctx.ahora(),
          ambiente: factura.ambiente ?? ambienteDe(c),
          ...(detalleNota
            ? {
                iva_detalle: JSON.stringify(detalleNota.iva_detalle),
                items_detalle: JSON.stringify(detalleNota.items),
                importe_no_gravado: detalleNota.importe_no_gravado,
                importe_exento: detalleNota.importe_exento,
                cliente_id: factura.cliente_id ?? null,
              }
            : {}),
        }),
      );
      repoVentas.autorizarComprobante(db(), id, {
        numero: res.numero,
        cae: res.cae,
        cae_vencimiento: res.cae_vencimiento,
        qr_datos: res.qr_datos ?? null,
        simulado: res.simulado ? 1 : 0,
        respuesta: JSON.stringify(res.respuesta ?? null),
        solicitud: res.solicitud ?? null,
      });
      ctx.servicios.auditoria.registrar('nota_credito_emitida', {
        entidad: 'venta',
        entidad_id: venta.id,
        detalle: { numero: res.numero, tipo: NOMBRES_COMPROBANTE[tipo], parcial: Boolean(itemsElegidos) },
      });
      return id;
    })();
  }

  /** Ítems de la factura de una venta con su estado de acreditación (para la pantalla de nota de crédito parcial). */
  function itemsAcreditables(ventaId) {
    const factura = autorizada(ventaId);
    if (!factura) throw new ErrorNegocio('La venta no tiene una factura autorizada.', { estado: 409 });
    if (factura.letra === 'C') return { factura, items: [] };
    const pendientes = new Set(itemsPendientesDeCredito(factura).map((it) => it.idx));
    return {
      factura,
      items: leerJson(factura.items_detalle, []).map((it, idx) => ({
        ...it,
        idx,
        acreditado: !pendientes.has(idx),
      })),
    };
  }

  // ------------------------------------------------------------------ Pendientes y reintentos

  function pendientes() {
    return repoVentas.listar(db(), {
      estado: 'completada',
      estados_fiscales: ['pendiente', 'error'],
      limite: 500,
    });
  }

  /** Reintenta todas las ventas pendientes o con error. */
  async function reintentarPendientes() {
    const lista = pendientes();
    const resultado = { total: lista.length, facturadas: 0, con_error: 0, errores: [] };
    for (const v of lista) {
      try {
        const r = await facturarVenta(v.id);
        if (r.ok) resultado.facturadas += 1;
        else {
          resultado.con_error += 1;
          resultado.errores.push({ venta_id: v.id, error: r.error });
        }
      } catch (e) {
        resultado.con_error += 1;
        resultado.errores.push({ venta_id: v.id, error: e.message });
        if (e.codigo === 'FACTURACION_NO_CONFIGURADA') break;
      }
    }
    return resultado;
  }

  /** Un paso del reintento automático: prueba las ventas pendientes cuyo turno ya llegó (espera creciente: 1, 2, 4… hasta 30 min). */
  async function reintentoAutomatico(ahora = ctx.reloj().getTime()) {
    const resultado = { intentadas: 0, facturadas: 0 };
    if (config().modo === 'deshabilitado') return resultado;
    for (const v of pendientes()) {
      const estadoReintento = reintentos.get(v.id) ?? { fallos: 0, proximo: 0 };
      if (ahora < estadoReintento.proximo) continue;
      resultado.intentadas += 1;
      let ok;
      try {
        ok = (await facturarVenta(v.id)).ok;
      } catch {
        ok = false;
      }
      if (ok) {
        resultado.facturadas += 1;
        reintentos.delete(v.id);
      } else {
        const fallos = estadoReintento.fallos + 1;
        reintentos.set(v.id, { fallos, proximo: ahora + Math.min(30, 2 ** (fallos - 1)) * 60_000 });
      }
    }
    return resultado;
  }

  function iniciarReintentos(cadaMs = 60_000) {
    if (temporizador) return;
    temporizador = setInterval(() => reintentoAutomatico().catch(() => {}), cadaMs);
    temporizador.unref?.();
  }

  // ------------------------------------------------------------------ Diagnóstico y activación del modo RI

  /** Prueba la conexión real con ARCA (autenticación, punto de venta, tipos de comprobante) sin emitir nada. */
  async function diagnostico() {
    const c = config();
    if (c.modo !== 'arca')
      throw new ErrorNegocio('Para probar la conexión elegí el modo "ARCA" y guardá.', { estado: 409 });
    const pv = puntoVentaVigente(c);
    if (!pv) throw new ErrorNegocio('Falta configurar el punto de venta.', { estado: 409 });
    const certs = estadoCertificados();
    if (!certs.certificado.cargado || !certs.clave.cargado)
      throw new ErrorNegocio('Falta cargar el certificado digital y la clave privada.', { estado: 409 });
    const fac = facturador();
    if (typeof fac.diagnostico !== 'function')
      throw new ErrorNegocio('Este modo de facturación no permite probar la conexión.', { estado: 409 });
    const tipos = esRI(c)
      ? TIPOS_A_VERIFICAR_RI
      : [TIPOS_COMPROBANTE.factura.C, TIPOS_COMPROBANTE.nota_credito.C];
    const pasos = await fac.diagnostico({ puntoVenta: pv, tipos });
    return { ambiente: c.ambiente, ok: pasos.every((p) => p.ok), pasos };
  }

  /**
   * Lista de comprobaciones antes de pasar a Responsable Inscripto.
   * `bloqueante`: si falla, no se puede activar. Las demás son avisos.
   */
  async function verificarActivacion() {
    const c = config();
    const items = [];
    const agregar = (clave, titulo, ok, detalle, bloqueante = true) =>
      items.push({ clave, titulo, ok, detalle, bloqueante });
    agregar(
      'modo',
      'Facturación electrónica con ARCA activada',
      c.modo === 'arca',
      c.modo === 'arca' ? 'Modo ARCA.' : 'Elegí el modo ARCA en Configuración › Facturación.',
    );
    agregar(
      'ambiente',
      'Ambiente de producción',
      c.ambiente === 'produccion',
      c.ambiente === 'produccion'
        ? 'Producción: los comprobantes tendrán validez fiscal.'
        : 'Está en homologación (pruebas).',
    );
    const faltan = [
      ['CUIT', c.cuit],
      ['Razón social', c.razon_social],
      ['Domicilio comercial', c.domicilio],
      ['Ingresos Brutos', c.ingresos_brutos],
      ['Inicio de actividades', c.inicio_actividades],
      ['Punto de venta de Responsable Inscripto', c.punto_venta_ri],
    ]
      .filter(([, v]) => !v)
      .map(([n]) => n);
    agregar(
      'datos',
      'Datos del emisor completos',
      !faltan.length,
      faltan.length ? `Faltan: ${faltan.join(', ')}.` : 'Completos.',
    );
    const certs = estadoCertificados();
    agregar(
      'certificado',
      'Certificado y clave cargados',
      certs.certificado.cargado && certs.clave.cargado,
      certs.certificado.cargado && certs.clave.cargado ? 'Cargados.' : 'Falta el certificado o la clave.',
    );
    if (c.modo === 'arca' && certs.certificado.cargado && certs.clave.cargado && c.punto_venta_ri) {
      const fac = facturador();
      try {
        const est = await fac.estado();
        agregar('conexion', 'Conexión con ARCA', Boolean(est.disponible), est.mensaje);
        const desfase = Math.abs(est.desfase_segundos ?? 0);
        agregar(
          'reloj',
          'Reloj de la computadora sincronizado',
          desfase <= DESFASE_RELOJ_MAXIMO_S,
          desfase <= DESFASE_RELOJ_MAXIMO_S
            ? 'Sincronizado con ARCA.'
            : `Está desfasado ${Math.round(desfase)} segundos: activá la hora automática de Windows.`,
        );
        if (est.disponible && typeof fac.diagnostico === 'function') {
          const pasos = await fac.diagnostico({ puntoVenta: c.punto_venta_ri, tipos: TIPOS_A_VERIFICAR_RI });
          const mal = pasos.filter((p) => !p.ok);
          agregar(
            'pv',
            `Punto de venta ${c.punto_venta_ri} habilitado para Factura A/B y notas de crédito A/B`,
            !mal.length,
            mal.length
              ? mal.map((p) => `${p.paso}: ${p.detalle}`).join(' · ')
              : 'Habilitado para los tipos 1, 6, 3 y 8.',
          );
        }
      } catch (e) {
        agregar('conexion', 'Conexión con ARCA', false, e.message);
      }
    }
    const sinConfirmar = db()
      .prepare('SELECT COUNT(*) FROM productos WHERE activo = 1 AND iva_confirmado = 0')
      .pluck()
      .get();
    agregar(
      'iva',
      'Alícuotas de IVA de los productos confirmadas',
      sinConfirmar === 0,
      sinConfirmar
        ? `${sinConfirmar} producto(s) con IVA sin confirmar (se factura con 10,5 %). Se puede activar igual: revisalos en Productos › IVA.`
        : 'Todas confirmadas.',
      false,
    );
    const pend = repoVentas.contarPendientesFiscales(db());
    agregar(
      'pendientes',
      'Ventas pendientes de facturar',
      pend === 0,
      pend
        ? `${pend} venta(s) pendiente(s): al activar se van a facturar como Factura B, ya no como C.`
        : 'Ninguna.',
      false,
    );
    return { listo: items.filter((i) => i.bloqueante).every((i) => i.ok), items, ya_activado: esRI(c) };
  }

  /** Pasa el comercio a Responsable Inscripto: backup automático, comprobaciones y registro de quién y cuándo. */
  async function activarRI({ confirmacion, usuario = hostname() }) {
    if (confirmacion !== 'ACTIVAR RESPONSABLE INSCRIPTO')
      throw new ErrorNegocio('Falta la confirmación escrita para activar el modo Responsable Inscripto.', {
        estado: 400,
      });
    if (esRI()) throw new ErrorNegocio('El comercio ya está como Responsable Inscripto.', { estado: 409 });
    const verificacion = await verificarActivacion();
    if (!verificacion.listo) {
      const mal = verificacion.items
        .filter((i) => i.bloqueante && !i.ok)
        .map((i) => `${i.titulo}: ${i.detalle}`);
      throw new ErrorNegocio(`No se puede activar todavía. ${mal.join(' · ')}`, {
        codigo: 'ACTIVACION_BLOQUEADA',
        estado: 409,
        datos: verificacion,
      });
    }
    const respaldo = ctx.servicios.respaldos.crearSincronico('antes de activar Responsable Inscripto');
    ctx.db.transaction(() => {
      ctx.servicios.configuracion.guardar({
        facturacion: {
          condicion_fiscal: 'responsable_inscripto',
          ri_activado_en: ctx.ahora(),
          ri_activado_por: usuario,
        },
      });
      ctx.servicios.auditoria.registrar('facturacion_modo_ri_activado', {
        detalle: { por: usuario, punto_venta: config().punto_venta_ri, respaldo: respaldo?.archivo ?? null },
      });
    })();
    return { ok: true, respaldo, configuracion: config() };
  }

  return {
    facturador,
    diagnostico,
    estado,
    guardarArchivo,
    estadoCertificados,
    tipoComprobante,
    puntoVentaVigente,
    facturarVenta,
    emitirNotaCredito,
    itemsAcreditables,
    tieneFacturaAutorizada: (ventaId) => Boolean(autorizada(ventaId)),
    pendientes,
    reintentarPendientes,
    reintentoAutomatico,
    iniciarReintentos,
    verificarActivacion,
    activarRI,
    nombresComprobante: NOMBRES_COMPROBANTE,
    TIPOS_RI,
  };
}
