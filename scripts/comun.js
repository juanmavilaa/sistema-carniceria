// Utilidades para los scripts de línea de comandos.
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Carpeta de datos según .env (DATA_DIR) o ./data. */
export function carpetaDatos() {
  const env = join(raiz, '.env');
  if (existsSync(env)) process.loadEnvFile(env);
  const conf = process.env.DATA_DIR ?? './data';
  return isAbsolute(conf) ? conf : resolve(raiz, conf);
}
