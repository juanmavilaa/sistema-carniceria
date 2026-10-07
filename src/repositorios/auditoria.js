import { sql } from '../db/conexion.js';

export const insertar = (db, r) =>
  sql(
    db,
    'INSERT INTO auditoria (fecha, accion, entidad, entidad_id, detalle) VALUES (@fecha, @accion, @entidad, @entidad_id, @detalle)',
  ).run(r);

export const listar = (db, { limite = 200, desde = 0 } = {}) =>
  sql(db, 'SELECT * FROM auditoria ORDER BY id DESC LIMIT ? OFFSET ?').all(limite, desde);
