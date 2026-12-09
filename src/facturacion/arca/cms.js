// Firma CMS (PKCS#7 SignedData) del pedido de acceso a ARCA (WSAA), sin dependencias externas.
// Node no trae firma CMS, así que se arma la estructura ASN.1/DER a mano y se firma con node:crypto.
import { createHash, createPrivateKey, sign, X509Certificate } from 'node:crypto';

const unir = (...partes) => Buffer.concat(partes);

function largo(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  for (let v = n; v > 0; v = Math.floor(v / 256)) bytes.unshift(v & 255);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

const tlv = (etiqueta, contenido) => unir(Buffer.from([etiqueta]), largo(contenido.length), contenido);
const secuencia = (...hijos) => tlv(0x30, unir(...hijos));
const conjunto = (...hijos) => tlv(0x31, unir(...hijos));
const octetos = (buffer) => tlv(0x04, buffer);
const nulo = () => Buffer.from([0x05, 0x00]);
const entero = (n) => tlv(0x02, Buffer.from([n]));
const contexto = (n, contenido) => tlv(0xa0 | n, contenido);
const horaUtc = (fecha) =>
  tlv(0x17, Buffer.from(`${fecha.toISOString().slice(2, 19).replace(/[-:T]/g, '')}Z`, 'ascii'));

function oid(texto) {
  const partes = texto.split('.').map(Number);
  const bytes = [partes[0] * 40 + partes[1]];
  for (const n of partes.slice(2)) {
    const grupo = [n & 0x7f];
    for (let v = Math.floor(n / 128); v > 0; v = Math.floor(v / 128)) grupo.unshift((v & 0x7f) | 0x80);
    bytes.push(...grupo);
  }
  return tlv(0x06, Buffer.from(bytes));
}

const OID = {
  datos: '1.2.840.113549.1.7.1',
  firmado: '1.2.840.113549.1.7.2',
  tipoContenido: '1.2.840.113549.1.9.3',
  resumenMensaje: '1.2.840.113549.1.9.4',
  horaFirma: '1.2.840.113549.1.9.5',
  rsa: '1.2.840.113549.1.1.1',
  sha256: '2.16.840.1.101.3.4.2.1',
  sha1: '1.3.14.3.2.26',
};

/** Lee un elemento DER: devuelve dónde empieza, dónde empieza su contenido y dónde termina. */
function leer(der, pos) {
  let largoContenido = der[pos + 1];
  let cabecera = 2;
  if (largoContenido & 0x80) {
    const cantidad = largoContenido & 0x7f;
    largoContenido = 0;
    for (let i = 0; i < cantidad; i++) largoContenido = largoContenido * 256 + der[pos + 2 + i];
    cabecera = 2 + cantidad;
  }
  return { etiqueta: der[pos], inicio: pos, cuerpo: pos + cabecera, fin: pos + cabecera + largoContenido };
}

/** Del certificado X.509 (DER) extrae el emisor y el número de serie tal como están codificados. */
function emisorYSerie(der) {
  const certificado = leer(der, 0);
  const datos = leer(der, certificado.cuerpo);
  let elemento = leer(der, datos.cuerpo);
  if (elemento.etiqueta === 0xa0) elemento = leer(der, elemento.fin); // versión (opcional)
  const serie = elemento;
  const algoritmo = leer(der, serie.fin);
  const emisor = leer(der, algoritmo.fin);
  return {
    serie: der.subarray(serie.inicio, serie.fin),
    emisor: der.subarray(emisor.inicio, emisor.fin),
  };
}

/**
 * Firma `contenido` (texto) con el certificado y la clave privada y devuelve el CMS en base64,
 * con el contenido incluido (equivale a `openssl cms -sign -nodetach -outform DER`).
 */
export function firmarCms(
  contenido,
  pemCertificado,
  pemClave,
  { resumen = 'sha256', ahora = new Date() } = {},
) {
  const datos = Buffer.from(contenido, 'utf8');
  const certificado = new X509Certificate(pemCertificado).raw;
  const { serie, emisor } = emisorYSerie(certificado);
  const oidResumen = OID[resumen];
  const algoritmoResumen = secuencia(oid(oidResumen), nulo());

  const atributos = [
    secuencia(oid(OID.tipoContenido), conjunto(oid(OID.datos))),
    secuencia(oid(OID.horaFirma), conjunto(horaUtc(ahora))),
    secuencia(oid(OID.resumenMensaje), conjunto(octetos(createHash(resumen).update(datos).digest()))),
  ].sort(Buffer.compare); // en un SET de DER los elementos van ordenados por su codificación
  const cuerpoAtributos = unir(...atributos);

  // Lo que se firma son los atributos codificados como SET (etiqueta 0x31); en el mensaje van con la etiqueta [0].
  const firma = sign(resumen, tlv(0x31, cuerpoAtributos), createPrivateKey(pemClave));

  const firmante = secuencia(
    entero(1),
    secuencia(emisor, serie),
    algoritmoResumen,
    contexto(0, cuerpoAtributos),
    secuencia(oid(OID.rsa), nulo()),
    octetos(firma),
  );
  const datosFirmados = secuencia(
    entero(1),
    conjunto(algoritmoResumen),
    secuencia(oid(OID.datos), contexto(0, octetos(datos))),
    contexto(0, certificado),
    conjunto(firmante),
  );
  return secuencia(oid(OID.firmado), contexto(0, datosFirmados)).toString('base64');
}

/** Número de serie del certificado (para saber si el ticket guardado corresponde al certificado actual). */
export const serieCertificado = (pem) => new X509Certificate(pem).serialNumber;
