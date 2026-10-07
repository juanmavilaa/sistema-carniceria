import { sql } from '../db/conexion.js';

export const listarPlantillas = (db, soloActivas) =>
  sql(db, `SELECT * FROM plantillas_desposte ${soloActivas ? 'WHERE activo = 1' : ''} ORDER BY nombre`).all();
export const obtenerPlantilla = (db, id) => sql(db, 'SELECT * FROM plantillas_desposte WHERE id = ?').get(id);
export const plantillaPorNombre = (db, nombre) =>
  sql(db, 'SELECT * FROM plantillas_desposte WHERE nombre = ? COLLATE NOCASE').get(nombre);
export const cortes = (db, plantillaId) =>
  sql(
    db,
    `SELECT c.*, p.nombre AS producto, p.unidad, p.precio FROM plantilla_cortes c JOIN productos p ON p.id = c.producto_id
     WHERE c.plantilla_id = ? ORDER BY c.orden, c.id`,
  ).all(plantillaId);
export const insertarPlantilla = (db, p) =>
  sql(
    db,
    'INSERT INTO plantillas_desposte (nombre, descripcion, merma, activo) VALUES (@nombre, @descripcion, @merma, 1)',
  ).run(p).lastInsertRowid;
export const actualizarPlantilla = (db, id, p) =>
  sql(
    db,
    'UPDATE plantillas_desposte SET nombre = @nombre, descripcion = @descripcion, merma = @merma, activo = @activo WHERE id = @id',
  ).run({
    ...p,
    id,
  });
export const borrarCortes = (db, plantillaId) =>
  sql(db, 'DELETE FROM plantilla_cortes WHERE plantilla_id = ?').run(plantillaId);
export const insertarCorte = (db, c) =>
  sql(
    db,
    'INSERT INTO plantilla_cortes (plantilla_id, producto_id, porcentaje, orden) VALUES (@plantilla_id, @producto_id, @porcentaje, @orden)',
  ).run(c);

export const insertarIngreso = (db, i) =>
  sql(
    db,
    `INSERT INTO ingresos_mercaderia (fecha, tipo, proveedor_id, plantilla_id, descripcion, peso_total, merma, costo_total, notas)
     VALUES (@fecha, @tipo, @proveedor_id, @plantilla_id, @descripcion, @peso_total, @merma, @costo_total, @notas)`,
  ).run(i).lastInsertRowid;
export const insertarIngresoItem = (db, i) =>
  sql(
    db,
    'INSERT INTO ingreso_items (ingreso_id, producto_id, cantidad, costo_unitario) VALUES (@ingreso_id, @producto_id, @cantidad, @costo_unitario)',
  ).run(i);
export const obtenerIngreso = (db, id) =>
  sql(
    db,
    `SELECT i.*, pr.razon_social AS proveedor, pl.nombre AS plantilla FROM ingresos_mercaderia i
     LEFT JOIN proveedores pr ON pr.id = i.proveedor_id LEFT JOIN plantillas_desposte pl ON pl.id = i.plantilla_id WHERE i.id = ?`,
  ).get(id);
export const itemsIngreso = (db, id) =>
  sql(
    db,
    `SELECT ii.*, p.nombre AS producto, p.unidad FROM ingreso_items ii JOIN productos p ON p.id = ii.producto_id WHERE ii.ingreso_id = ? ORDER BY ii.id`,
  ).all(id);
export const listarIngresos = (db, desde, hasta, limite) =>
  sql(
    db,
    `SELECT i.*, pr.razon_social AS proveedor, pl.nombre AS plantilla,
       (SELECT COUNT(*) FROM ingreso_items ii WHERE ii.ingreso_id = i.id) AS cantidad_items,
       (SELECT c.id FROM compras c WHERE c.ingreso_id = i.id LIMIT 1) AS compra_id
     FROM ingresos_mercaderia i LEFT JOIN proveedores pr ON pr.id = i.proveedor_id
     LEFT JOIN plantillas_desposte pl ON pl.id = i.plantilla_id
     WHERE i.fecha >= ? AND i.fecha < ? ORDER BY i.id DESC LIMIT ?`,
  ).all(desde, hasta, limite);
