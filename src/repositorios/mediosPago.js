import { sql } from '../db/conexion.js';

export const listar = (db, soloActivos = false) =>
  sql(db, `SELECT * FROM medios_pago ${soloActivos ? 'WHERE activo = 1' : ''} ORDER BY orden, id`).all();
export const obtener = (db, id) => sql(db, 'SELECT * FROM medios_pago WHERE id = ?').get(id);
export const porCodigo = (db, codigo) => sql(db, 'SELECT * FROM medios_pago WHERE codigo = ?').get(codigo);
export const efectivo = (db) =>
  sql(db, 'SELECT * FROM medios_pago WHERE es_efectivo = 1 ORDER BY id LIMIT 1').get();
export const insertar = (db, m) =>
  sql(
    db,
    'INSERT INTO medios_pago (codigo, nombre, es_efectivo, activo, orden) VALUES (@codigo, @nombre, @es_efectivo, @activo, @orden)',
  ).run(m).lastInsertRowid;
export const actualizar = (db, id, m) =>
  sql(db, 'UPDATE medios_pago SET nombre = @nombre, activo = @activo, orden = @orden WHERE id = @id').run({
    ...m,
    id,
  });
