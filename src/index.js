// Punto de entrada: levanta el servidor en 127.0.0.1.
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearContexto } from './contexto.js';
import { construirApp } from './servidor.js';
import { LogRotativo } from './lib/logRotativo.js';
import { MENSAJE_NO_AUTORIZADO, validarLicencia } from './licencia/licencia.js';

// Licencia ligada al equipo: se valida antes de abrir la base de datos o el servidor.
if (!(await validarLicencia())) {
  console.error(`\n  ${MENSAJE_NO_AUTORIZADO}\n`);
  process.exit(3);
}

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const archivoEnv = join(raiz, '.env');
if (existsSync(archivoEnv)) process.loadEnvFile(archivoEnv);

const puerto = Number(process.env.PUERTO ?? 3210);
const dataDirConf = process.env.DATA_DIR ?? './data';
const dataDir = isAbsolute(dataDirConf) ? dataDirConf : resolve(raiz, dataDirConf);

const logStream = new LogRotativo(join(dataDir, 'logs'), {
  espejo: process.stdout.isTTY ? process.stdout : null,
});
const logger = { level: process.env.NIVEL_LOG ?? 'info', stream: logStream };

const ctx = crearContexto({ dataDir });
const app = await construirApp(ctx, { logger });
ctx.logger = app.log;

function respaldoDiario() {
  try {
    ctx.optimizar();
    const r = ctx.servicios.respaldos.automaticoDiario();
    if (r) app.log.info({ archivo: r.archivo }, 'Respaldo diario creado');
  } catch (e) {
    app.log.error({ err: e }, 'No se pudo crear el respaldo diario');
  }
}

const archivoPid = join(dataDir, 'servidor.pid');
async function cerrar() {
  clearInterval(intervalo);
  await app.close();
  ctx.cerrar();
  rmSync(archivoPid, { force: true });
  process.exit(0);
}
let intervalo;
ctx.apagar = cerrar;

try {
  await app.listen({ port: puerto, host: '127.0.0.1' });
  writeFileSync(archivoPid, String(process.pid));
  respaldoDiario();
  // Las ventas que no se pudieron facturar (sin internet, ARCA caído) se reintentan solas, con espera creciente.
  ctx.servicios.facturacion.iniciarReintentos();
  intervalo = setInterval(respaldoDiario, 60 * 60 * 1000);
  process.on('SIGINT', cerrar);
  process.on('SIGTERM', cerrar);
  app.log.info(`Sistema de carnicería listo en http://127.0.0.1:${puerto}`);
} catch (e) {
  app.log.error({ err: e }, 'No se pudo iniciar el servidor');
  console.error(
    e.code === 'EADDRINUSE' ? `El puerto ${puerto} ya está en uso: ¿el sistema ya está abierto?` : e.message,
  );
  process.exit(1);
}
