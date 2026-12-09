// Conexión HTTPS con los servidores de ARCA.
// El servicio de factura electrónica de producción (servicios1.afip.gov.ar) usa una clave Diffie-Hellman chica que
// Node rechaza por defecto ("dh key too small"). Se baja el nivel de seguridad TLS solo para estos servidores,
// y únicamente para destinos de ARCA; el resto del sistema no se ve afectado.
import { request } from 'node:https';

const DESTINOS_PERMITIDOS = /(^|\.)(afip\.gov\.ar|afip\.gob\.ar|arca\.gob\.ar)$/i;

/**
 * Pedido HTTPS con la misma forma básica de `fetch` (devuelve { ok, status, text() }).
 * @param {string} url
 * @param {{ method?: string, headers?: Record<string,string>, body?: string, signal?: AbortSignal }} [o]
 */
export function llamarArca(url, { method = 'GET', headers = {}, body, signal } = {}) {
  const destino = new URL(url);
  if (destino.protocol !== 'https:' || !DESTINOS_PERMITIDOS.test(destino.hostname)) {
    return Promise.reject(new Error('Destino no permitido.'));
  }
  return new Promise((resolve, reject) => {
    const pedido = request(
      {
        hostname: destino.hostname,
        port: destino.port || 443,
        path: `${destino.pathname}${destino.search}`,
        method,
        headers: { ...headers, 'content-length': Buffer.byteLength(body ?? '') },
        minVersion: 'TLSv1.2',
        ciphers: 'DEFAULT@SECLEVEL=0',
        signal,
      },
      (respuesta) => {
        const partes = [];
        respuesta.on('data', (parte) => partes.push(parte));
        respuesta.on('error', reject);
        respuesta.on('end', () => {
          const texto = Buffer.concat(partes).toString('utf8');
          resolve({
            ok: respuesta.statusCode >= 200 && respuesta.statusCode < 300,
            status: respuesta.statusCode,
            text: async () => texto,
          });
        });
      },
    );
    pedido.on('error', reject);
    pedido.end(body);
  });
}
