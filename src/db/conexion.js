import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { migrar } from './migrador.js';

/**
 * Abre (o crea) la base SQLite, activa WAL y claves foráneas, y aplica las migraciones pendientes.
 * @param {string} ruta Ruta del archivo, o ':memory:' para tests.
 */
export function abrirBase(ruta) {
  if (ruta !== ':memory:') mkdirSync(dirname(ruta), { recursive: true });
  const db = new Database(ruta);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');
  migrar(db);
  return db;
}

const cache = new WeakMap();

/** Devuelve una sentencia preparada cacheada por conexión. */
export function sql(db, texto) {
  let mapa = cache.get(db);
  if (!mapa) {
    mapa = new Map();
    cache.set(db, mapa);
  }
  let st = mapa.get(texto);
  if (!st) {
    st = db.prepare(texto);
    mapa.set(texto, st);
  }
  return st;
}
