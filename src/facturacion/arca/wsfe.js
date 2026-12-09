// WSFEv1: servicio de factura electrónica de ARCA (SOAP sobre HTTPS). Sin dependencias externas.
// El orden de los elementos sigue el esquema oficial (WSDL): ARCA rechaza el pedido si cambia.
import { ErrorArca } from './wsaa.js';
import { llamarArca } from './red.js';

const ESPACIO = 'http://ar.gov.afip.dif.FEV1/';
const ESPERA_MAXIMA_MS = 45_000;

export const escaparXml = (valor) =>
  String(valor).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const desescapar = (texto) =>
  texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** Contenido del primer elemento con ese nombre (se ignora el prefijo de espacio de nombres). */
export function etiqueta(xml, nombre) {
  const m = new RegExp(`<(?:[\\w-]+:)?${nombre}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${nombre}>`).exec(
    xml ?? '',
  );
  return m ? desescapar(m[1].trim()) : null;
}

/** Contenido de todos los elementos con ese nombre. */
export function etiquetas(xml, nombre) {
  const patron = new RegExp(`<(?:[\\w-]+:)?${nombre}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${nombre}>`, 'g');
  return [...(xml ?? '').matchAll(patron)].map((m) => m[1]);
}

const lista = (xml, contenedor, elemento) => etiquetas(etiqueta(xml, contenedor) ?? '', elemento);
const codigoYMensaje = (bloque) => ({
  codigo: Number(etiqueta(bloque, 'Code')),
  mensaje: etiqueta(bloque, 'Msg') ?? '',
});

export const erroresDe = (xml) => lista(xml, 'Errors', 'Err').map(codigoYMensaje);
export const eventosDe = (xml) => lista(xml, 'Events', 'Evt').map(codigoYMensaje);
export const observacionesDe = (xml) => lista(xml, 'Observaciones', 'Obs').map(codigoYMensaje);

const textoErrores = (errores) => errores.map((e) => `${e.mensaje} (código ${e.codigo})`).join(' · ');

/** Importe en pesos con dos decimales, como lo pide ARCA (los importes del sistema están en centavos). */
export const pesosArca = (centavos) => (Math.round(centavos) / 100).toFixed(2);

/** Cliente del servicio de factura electrónica. */
export class ClienteWsfe {
  /**
   * @param {{ url: string, cuit: string, ticket: () => Promise<{token: string, sign: string}>, llamar?: typeof llamarArca }} o
   */
  constructor({ url, cuit, ticket, llamar = llamarArca }) {
    this.url = url;
    this.cuit = cuit;
    this.ticket = ticket;
    this.llamar = llamar;
  }

  async #autenticacion() {
    const t = await this.ticket();
    return `<ar:Auth><ar:Token>${escaparXml(t.token)}</ar:Token><ar:Sign>${escaparXml(t.sign)}</ar:Sign><ar:Cuit>${this.cuit}</ar:Cuit></ar:Auth>`;
  }

  /** Envía una operación SOAP y devuelve el XML de la respuesta. Un error de red se marca con `red: true`. */
  async #enviar(operacion, cuerpo) {
    const sobre =
      '<?xml version="1.0" encoding="utf-8"?>' +
      `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ar="${ESPACIO}">` +
      `<soap:Body><ar:${operacion}>${cuerpo}</ar:${operacion}></soap:Body></soap:Envelope>`;
    let respuesta;
    let texto;
    try {
      respuesta = await this.llamar(this.url, {
        method: 'POST',
        headers: { 'content-type': 'text/xml; charset=utf-8', soapaction: `"${ESPACIO}${operacion}"` },
        body: sobre,
        signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
      });
      texto = await respuesta.text();
      this.fechaServidor = respuesta.headers?.get?.('date') ?? this.fechaServidor ?? null;
    } catch {
      throw new ErrorArca('No se pudo conectar con ARCA. Verificá la conexión a internet.', { red: true });
    }
    const falla = etiqueta(texto, 'faultstring');
    if (falla !== null) throw new ErrorArca(`ARCA devolvió un error: ${falla}`);
    if (!respuesta.ok || !etiqueta(texto, `${operacion}Result`)) {
      throw new ErrorArca(`ARCA respondió algo inesperado (HTTP ${respuesta.status}).`, {
        red: respuesta.status >= 500,
      });
    }
    return etiqueta(texto, `${operacion}Result`);
  }

  /** Estado de los servidores de ARCA (no requiere autenticación). */
  async dummy() {
    const r = await this.#enviar('FEDummy', '');
    return { app: etiqueta(r, 'AppServer'), db: etiqueta(r, 'DbServer'), auth: etiqueta(r, 'AuthServer') };
  }

  /** Número del último comprobante autorizado para un punto de venta y tipo (0 si todavía no hay ninguno). */
  async ultimoAutorizado(puntoVenta, tipo) {
    const r = await this.#enviar(
      'FECompUltimoAutorizado',
      `${await this.#autenticacion()}<ar:PtoVta>${puntoVenta}</ar:PtoVta><ar:CbteTipo>${tipo}</ar:CbteTipo>`,
    );
    const errores = erroresDe(r);
    if (errores.length)
      throw new ErrorArca(`ARCA no pudo informar el último comprobante: ${textoErrores(errores)}`);
    return Number(etiqueta(r, 'CbteNro') ?? 0);
  }

  /** Datos de un comprobante ya emitido, o null si ARCA no lo tiene. */
  async consultar(puntoVenta, tipo, numero) {
    const r = await this.#enviar(
      'FECompConsultar',
      `${await this.#autenticacion()}<ar:FeCompConsReq><ar:CbteTipo>${tipo}</ar:CbteTipo><ar:CbteNro>${numero}</ar:CbteNro><ar:PtoVta>${puntoVenta}</ar:PtoVta></ar:FeCompConsReq>`,
    );
    const resultado = etiqueta(r, 'ResultGet');
    if (!resultado) return null;
    return {
      resultado: etiqueta(resultado, 'Resultado'),
      cae: etiqueta(resultado, 'CodAutorizacion'),
      caeVencimiento: etiqueta(resultado, 'FchVto'),
      fecha: etiqueta(resultado, 'CbteFch'),
      importeTotal: Number(etiqueta(resultado, 'ImpTotal')),
      docTipo: Number(etiqueta(resultado, 'DocTipo')),
      docNro: etiqueta(resultado, 'DocNro'),
    };
  }

  /**
   * Pide el CAE de un comprobante. `detalle` es el XML de <FECAEDetRequest> ya armado.
   * Devuelve { resultado: 'A'|'R'|'P', cae, caeVencimiento, observaciones, errores, eventos, fechaProceso }.
   */
  async solicitar({ puntoVenta, tipo, detalle }) {
    const r = await this.#enviar(
      'FECAESolicitar',
      `${await this.#autenticacion()}<ar:FeCAEReq><ar:FeCabReq><ar:CantReg>1</ar:CantReg><ar:PtoVta>${puntoVenta}</ar:PtoVta><ar:CbteTipo>${tipo}</ar:CbteTipo></ar:FeCabReq>` +
        `<ar:FeDetReq><ar:FECAEDetRequest>${detalle}</ar:FECAEDetRequest></ar:FeDetReq></ar:FeCAEReq>`,
    );
    const detalleRespuesta = etiqueta(r, 'FECAEDetResponse') ?? '';
    return {
      resultado:
        etiqueta(detalleRespuesta, 'Resultado') ?? etiqueta(etiqueta(r, 'FeCabResp') ?? '', 'Resultado'),
      cae: etiqueta(detalleRespuesta, 'CAE') || null,
      caeVencimiento: etiqueta(detalleRespuesta, 'CAEFchVto') || null,
      observaciones: observacionesDe(detalleRespuesta),
      errores: erroresDe(r),
      eventos: eventosDe(r),
      fechaProceso: etiqueta(etiqueta(r, 'FeCabResp') ?? '', 'FchProceso'),
    };
  }

  // ------------------------------------------------------------------ Tablas de ARCA (para verificar la configuración)

  async #tabla(operacion, elemento, extra = '') {
    const r = await this.#enviar(operacion, `${await this.#autenticacion()}${extra}`);
    const errores = erroresDe(r);
    if (errores.length) throw new ErrorArca(textoErrores(errores));
    return etiquetas(etiqueta(r, 'ResultGet') ?? '', elemento);
  }

  async puntosVenta() {
    return (await this.#tabla('FEParamGetPtosVenta', 'PtoVenta')).map((b) => ({
      numero: Number(etiqueta(b, 'Nro')),
      emision: etiqueta(b, 'EmisionTipo'),
      bloqueado: etiqueta(b, 'Bloqueado') === 'S',
      baja: etiqueta(b, 'FchBaja') && etiqueta(b, 'FchBaja') !== 'NULL' ? etiqueta(b, 'FchBaja') : null,
    }));
  }

  async tiposComprobante() {
    return (await this.#tabla('FEParamGetTiposCbte', 'CbteTipo')).map((b) => ({
      id: Number(etiqueta(b, 'Id')),
      descripcion: etiqueta(b, 'Desc'),
    }));
  }

  /** Alícuotas de IVA que reconoce ARCA (FEParamGetTiposIva): { id, descripcion }. */
  async tiposIva() {
    return (await this.#tabla('FEParamGetTiposIva', 'IvaTipo')).map((b) => ({
      id: Number(etiqueta(b, 'Id')),
      descripcion: etiqueta(b, 'Desc'),
    }));
  }

  /** Condiciones frente al IVA del receptor admitidas; `clase` opcional: 'A', 'B' o 'C'. */
  async condicionesIvaReceptor(clase = '') {
    const extra = clase ? `<ar:ClaseCmp>${clase}</ar:ClaseCmp>` : '';
    return (await this.#tabla('FEParamGetCondicionIvaReceptor', 'CondicionIvaReceptor', extra)).map((b) => ({
      id: Number(etiqueta(b, 'Id')),
      descripcion: etiqueta(b, 'Desc'),
      clase: etiqueta(b, 'Cmp_Clase'),
    }));
  }
}
