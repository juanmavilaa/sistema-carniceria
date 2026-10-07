import { sql } from '../db/conexion.js';

export const leerTodo = (db) => sql(db, 'SELECT clave, valor FROM configuracion').all();
export const leer = (db, clave) =>
  sql(db, 'SELECT valor FROM configuracion WHERE clave = ?').pluck().get(clave);
export const escribir = (db, clave, valor) =>
  sql(
    db,
    'INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor',
  ).run(clave, valor);
