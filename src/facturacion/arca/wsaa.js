// WSAA: autenticación ante ARCA. Devuelve un "ticket de acceso" (token + sign) para el servicio wsfe.
// ARCA entrega un solo ticket vigente por certificado y servicio (dura unas 12 horas): se guarda en disco y se reutiliza.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { firmarCms, serieCertificado } from './cms.js';
import { llamarArca } from './red.js';

export const AMBIENTES = {
  homologacion: {
    nombre: 'homologación (pruebas)',
    wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx',
  },
  produccion: {
    nombre: 'producción',
    wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx',
  },
};

const MARGEN_RENOVACION_MS = 10 * 60 * 1000;
const ESPERA_MAXIMA_MS = 40_000;

/** Error de comunicación o de respuesta de ARCA, con un mensaje apto para mostrarle al usuario. */
export class ErrorArca extends Error {
  constructor(mensaje, { codigo = null, red = false } = {}) {
    super(mensaje);
    this.name = 'ErrorArca';
    this.codigo = codigo;
    this.red = red;
  }
}

const desescapar = (texto) =>
  texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

const etiqueta = (xml, nombre) =>
  new RegExp(`<(?:[\\w-]+:)?${nombre}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${nombre}>`).exec(xml)?.[1] ?? null;

/** Traduce los errores típicos del WSAA a un mensaje que se entienda. */
function traducirFalla(texto) {
  const t = String(texto);
  if (/alreadyAuthenticated/i.test(t))
    return 'ARCA ya entregó un ticket de acceso vigente para este certificado y no está guardado en este equipo. Esperá a que venza (hasta 12 horas) o volvé a usar el equipo donde se pidió.';
  if (/cert\.untrusted|certificate.*untrusted/i.test(t))
    return 'ARCA no reconoce el certificado en este ambiente. Revisá que el ambiente elegido (homologación o producción) coincida con el tipo de certificado cargado.';
  if (/notAuthorized|not\.authorized|no autorizado a acceder/i.test(t))
    return 'El certificado todavía no está autorizado para usar la Facturación Electrónica (wsfe). En ARCA, entrá a "Administrador de Relaciones de Clave Fiscal" y creá una relación que asocie este certificado (computador fiscal) con el servicio "Facturación Electrónica".';
  if (/cert\.expired/i.test(t))
    return 'El certificado digital está vencido. Hay que generar uno nuevo en ARCA.';
  if (/sign\.invalid|cms\.bad|cms\.sign|bad\.cms/i.test(t))
    return 'ARCA no pudo validar la firma. Verificá que la clave privada sea la del certificado cargado.';
  if (/badtime|generationTime|expirationTime|expiredToken/i.test(t))
    return 'La hora de esta computadora no coincide con la de ARCA. Activá la hora automática de Windows y probá de nuevo.';
  return `ARCA rechazó la autenticación: ${t.replace(/\s+/g, ' ').trim()}`;
}

/** Hora argentina (UTC-3) en el formato que pide el WSAA, sin depender de la zona horaria de la PC. */
const horaArgentina = (ms) => `${new Date(ms - 3 * 3600_000).toISOString().slice(0, 19)}-03:00`;

function pedidoDeAcceso(ahora, servicio) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<loginTicketRequest version="1.0"><header>' +
    `<uniqueId>${Math.floor(ahora / 1000)}</uniqueId>` +
    `<generationTime>${horaArgentina(ahora - 10 * 60_000)}</generationTime>` +
    `<expirationTime>${horaArgentina(ahora + 10 * 60_000)}</expirationTime>` +
    `</header><service>${servicio}</service></loginTicketRequest>`
  );
}

function leerCache(ruta, ambiente, serie, ahora) {
  try {
    if (!existsSync(ruta)) return null;
    const t = JSON.parse(readFileSync(ruta, 'utf8'));
    if (t.ambiente !== ambiente || t.serie !== serie) return null;
    return t.expira - ahora > MARGEN_RENOVACION_MS ? t : null;
  } catch {
    return null;
  }
}

function guardarCache(ruta, ticket) {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, JSON.stringify(ticket), { mode: 0o600 });
  try {
    chmodSync(ruta, 0o600);
  } catch {
    /* en Windows no aplica */
  }
}

const pendientes = new Map();

/**
 * Devuelve { token, sign, expira } vigente. Si hay uno guardado y sirve, lo reutiliza; si no, lo pide a ARCA.
 * @param {{ ambiente: 'homologacion'|'produccion', rutaCertificado: string, rutaClave: string, rutaCache: string,
 *           servicio?: string, ahora?: () => number, llamar?: typeof llamarArca }} o
 */
export function obtenerTicket(o) {
  const clave = `${o.ambiente}|${o.rutaCache}`;
  if (!pendientes.has(clave)) {
    // Si dos pedidos llegan a la vez comparten el mismo trámite (ARCA no permite dos tickets a la vez).
    pendientes.set(
      clave,
      pedirTicket(o).finally(() => pendientes.delete(clave)),
    );
  }
  return pendientes.get(clave);
}

async function pedirTicket({
  ambiente,
  rutaCertificado,
  rutaClave,
  rutaCache,
  servicio = 'wsfe',
  ahora = Date.now,
  llamar = llamarArca,
}) {
  const entorno = AMBIENTES[ambiente];
  if (!entorno) throw new ErrorArca('El ambiente de facturación no es válido.');
  if (!existsSync(rutaCertificado) || !existsSync(rutaClave))
    throw new ErrorArca('Falta cargar el certificado digital o la clave privada.');
  const pemCertificado = readFileSync(rutaCertificado, 'utf8');
  const pemClave = readFileSync(rutaClave, 'utf8');
  let serie;
  try {
    serie = serieCertificado(pemCertificado);
  } catch {
    throw new ErrorArca('El archivo del certificado no es válido.');
  }

  const guardado = leerCache(rutaCache, ambiente, serie, ahora());
  if (guardado) return guardado;

  let cms;
  try {
    cms = firmarCms(pedidoDeAcceso(ahora(), servicio), pemCertificado, pemClave);
  } catch {
    throw new ErrorArca(
      'No se pudo firmar con la clave privada. Verificá que sea la clave del certificado cargado.',
    );
  }
  const sobre =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov">' +
    `<soapenv:Header/><soapenv:Body><wsaa:loginCms><wsaa:in0>${cms}</wsaa:in0></wsaa:loginCms></soapenv:Body></soapenv:Envelope>`;

  let respuesta;
  let texto;
  try {
    respuesta = await llamar(entorno.wsaa, {
      method: 'POST',
      headers: { 'content-type': 'text/xml; charset=utf-8', soapaction: '""' },
      body: sobre,
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
    });
    texto = await respuesta.text();
  } catch {
    throw new ErrorArca(
      'No se pudo conectar con ARCA. Verificá la conexión a internet; la venta queda pendiente de facturar.',
      { red: true },
    );
  }

  const falla = etiqueta(texto, 'faultstring');
  if (falla !== null)
    throw new ErrorArca(traducirFalla(desescapar(falla)), { codigo: etiqueta(texto, 'faultcode') });
  const respuestaXml = etiqueta(texto, 'loginCmsReturn');
  if (!respuestaXml)
    throw new ErrorArca('ARCA respondió algo inesperado al autenticar. Probá de nuevo en unos minutos.');
  const ticketXml = desescapar(respuestaXml);
  const token = etiqueta(ticketXml, 'token');
  const firma = etiqueta(ticketXml, 'sign');
  const vence = Date.parse(etiqueta(ticketXml, 'expirationTime') ?? '');
  if (!token || !firma || Number.isNaN(vence))
    throw new ErrorArca('La respuesta de autenticación de ARCA no es válida.');

  const ticket = { ambiente, serie, token, sign: firma, expira: vence };
  guardarCache(rutaCache, ticket);
  return ticket;
}
