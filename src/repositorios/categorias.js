import { sql } from '../db/conexion.js';

export const listar = (db, tipo, soloActivas = false) =>
  sql(
    db,
    `SELECT * FROM categorias WHERE tipo = ? ${soloActivas ? 'AND activo = 1' : ''} ORDER BY orden, nombre COLLATE NOCASE`,
  ).all(tipo);
export const obtener = (db, id) => sql(db, 'SELECT * FROM categorias WHERE id = ?').get(id);
export const porNombre = (db, tipo, nombre) =>
  sql(db, 'SELECT * FROM categorias WHERE tipo = ? AND nombre = ? COLLATE NOCASE').get(tipo, nombre);
export const insertar = (db, c) =>
  sql(
    db,
    'INSERT INTO categorias (nombre, tipo, orden, activo) VALUES (@nombre, @tipo, @orden, @activo)',
  ).run(c).lastInsertRowid;
export const actualizar = (db, id, c) =>
  sql(db, 'UPDATE categorias SET nombre = @nombre, orden = @orden, activo = @activo WHERE id = @id').run({
    ...c,
    id,
  });
export const eliminar = (db, id) => sql(db, 'DELETE FROM categorias WHERE id = ?').run(id);
export const enUso = (db, id) =>
  sql(
    db,
    'SELECT (SELECT COUNT(*) FROM productos WHERE categoria_id = ?) + (SELECT COUNT(*) FROM gastos WHERE categoria_id = ?)',
  )
    .pluck()
    .get(id, id) > 0;
