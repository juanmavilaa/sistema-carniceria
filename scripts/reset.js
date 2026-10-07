// Vuelve el sistema a cero: guarda una copia de la base actual y la borra.
// La próxima vez que se inicie, arranca el asistente de configuración inicial.
// Uso: npm run reset   (con el sistema detenido)
import Database from 'better-sqlite3';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { carpetaDatos } from './comun.js';

const dataDir = carpetaDatos();
const base = join(dataDir, 'carniceria.db');

if (!existsSync(base)) {
  console.log('No hay datos para borrar: el sistema ya está en cero.');
  process.exit(0);
}

const d = new Date();
const dos = (n) => String(n).padStart(2, '0');
const sello = `${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}-${dos(d.getHours())}${dos(d.getMinutes())}${dos(d.getSeconds())}`;
// Mismo formato que los respaldos del sistema, para poder restaurarlo desde Configuración › Respaldos.
const destino = join(dataDir, 'respaldos', `respaldo-${sello}-antes-de-reset.db`);
mkdirSync(join(dataDir, 'respaldos'), { recursive: true });
try {
  const db = new Database(base);
  db.prepare('VACUUM INTO ?').run(destino);
  db.close();
  for (const sufijo of ['', '-wal', '-shm']) rmSync(`${base}${sufijo}`, { force: true });
} catch (e) {
  console.error(
    `No se pudo borrar la base (${e.code}). ¿El sistema está abierto? Cerralo con detener.bat y probá de nuevo.`,
  );
  process.exit(1);
}
console.log(`Listo. Se guardó una copia en ${destino}.`);
console.log('Al iniciar el sistema aparecerá el asistente de configuración inicial.');
