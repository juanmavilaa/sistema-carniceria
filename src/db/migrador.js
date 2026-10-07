import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const carpeta = join(dirname(fileURLToPath(import.meta.url)), 'migraciones');

/** Lista de migraciones disponibles ordenadas por número de versión. */
export function migracionesDisponibles() {
  return readdirSync(carpeta)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort()
    .map((archivo) => ({ version: Number(archivo.slice(0, 3)), archivo }));
}

/**
 * Aplica, en orden y cada una en su transacción, las migraciones que todavía no se aplicaron.
 * Devuelve las versiones aplicadas en esta llamada.
 */
export function migrar(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS esquema_version (
    version INTEGER PRIMARY KEY,
    archivo TEXT NOT NULL,
    aplicada_en TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )`);
  const aplicadas = new Set(db.prepare('SELECT version FROM esquema_version').pluck().all());
  const nuevas = [];
  for (const m of migracionesDisponibles()) {
    if (aplicadas.has(m.version)) continue;
    const contenido = readFileSync(join(carpeta, m.archivo), 'utf8');
    db.transaction(() => {
      db.exec(contenido);
      db.prepare('INSERT INTO esquema_version (version, archivo) VALUES (?, ?)').run(m.version, m.archivo);
    })();
    nuevas.push(m.version);
  }
  return nuevas;
}
