// Licencia ligada al equipo: HMAC-SHA256 de la huella del hardware con una clave secreta.
// El archivo de licencia guarda solamente ese hash (no contiene datos del equipo).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { obtenerHuella } from './huella.js';

export const MENSAJE_NO_AUTORIZADO =
  'Este sistema no está autorizado para ejecutarse en este equipo. Comunicate con quien te lo instaló.';

/** Fuera de la carpeta del sistema y de las carpetas temporales: sobrevive a reinstalaciones y limpiezas. */
export function rutaLicencia() {
  const base =
    process.platform === 'win32'
      ? join(process.env.ProgramData ?? 'C:\\ProgramData', 'SistemaCarniceria')
      : join(homedir(), '.sistema-carniceria');
  return join(base, 'license.lock');
}

async function leerClave() {
  try {
    const { CLAVE_SECRETA } = await import('./clave.js');
    return typeof CLAVE_SECRETA === 'string' && CLAVE_SECRETA.length >= 32 ? CLAVE_SECRETA : null;
  } catch {
    return null;
  }
}

const calcularHash = (huella, clave) => createHmac('sha256', clave).update(huella).digest('hex');

/**
 * Calcula el hash de este equipo y lo guarda en el archivo de licencia.
 * Si ya existe una licencia no la pisa, salvo que se pida con `reemplazar`.
 */
export async function generarLicencia({ ruta = rutaLicencia(), reemplazar = false } = {}) {
  const clave = await leerClave();
  if (!clave) throw new Error('Falta la clave secreta (src/licencia/clave.js).');
  if (existsSync(ruta) && !reemplazar) {
    throw new Error(
      `Ya existe una licencia en ${ruta}. Para reemplazarla ejecutá el comando con --reemplazar.`,
    );
  }
  const { huella, validas, partes } = obtenerHuella();
  if (validas < 2) {
    const si = (x) => (x ? 'sí' : 'no');
    throw new Error(
      `No se pudieron leer suficientes datos de este equipo (se leyeron ${validas} de 3 y se necesitan 2). ` +
        `Placa: ${si(partes.placa)}, disco o número de serie: ${si(partes.disco)}, red: ${si(partes.red)} ` +
        `(sistema: ${process.platform}, versión de la licencia: 2).`,
    );
  }
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, `${calcularHash(huella, clave)}\n`, 'utf8');
  return { ruta, identificadores: validas };
}

/** true si el archivo de licencia existe y corresponde a este equipo. */
export async function validarLicencia({ ruta = rutaLicencia() } = {}) {
  try {
    const clave = await leerClave();
    if (!clave || !existsSync(ruta)) return false;
    const guardado = Buffer.from(readFileSync(ruta, 'utf8').trim(), 'utf8');
    const actual = Buffer.from(calcularHash(obtenerHuella().huella, clave), 'utf8');
    return guardado.length === actual.length && timingSafeEqual(guardado, actual);
  } catch {
    return false;
  }
}
