import { sql } from '../db/conexion.js';

const SALDO = `(SELECT COALESCE(SUM(total), 0) FROM compras WHERE proveedor_id = p.id)
             - (SELECT COALESCE(SUM(monto), 0) FROM pagos_proveedores WHERE proveedor_id = p.id)`;

export const listar = (db, soloActivos) =>
  sql(
    db,
    `SELECT p.*, ${SALDO} AS saldo FROM proveedores p ${soloActivos ? 'WHERE p.activo = 1' : ''} ORDER BY p.razon_social COLLATE NOCASE`,
  ).all();
export const obtener = (db, id) =>
  sql(db, `SELECT p.*, ${SALDO} AS saldo FROM proveedores p WHERE p.id = ?`).get(id);
export const insertar = (db, p) =>
  sql(
    db,
    'INSERT INTO proveedores (razon_social, cuit, telefono, rubro, notas, activo, creado_en) VALUES (@razon_social, @cuit, @telefono, @rubro, @notas, 1, @creado_en)',
  ).run(p).lastInsertRowid;
export const actualizar = (db, id, p) =>
  sql(
    db,
    'UPDATE proveedores SET razon_social = @razon_social, cuit = @cuit, telefono = @telefono, rubro = @rubro, notas = @notas, activo = @activo WHERE id = @id',
  ).run({ ...p, id });

export const insertarCompra = (db, c) =>
  sql(
    db,
    `INSERT INTO compras (proveedor_id, fecha, numero_comprobante, total, detalle, ingreso_id, creado_en)
     VALUES (@proveedor_id, @fecha, @numero_comprobante, @total, @detalle, @ingreso_id, @creado_en)`,
  ).run(c).lastInsertRowid;
export const obtenerCompra = (db, id) =>
  sql(
    db,
    `SELECT c.*, p.razon_social AS proveedor, c.total - COALESCE((SELECT SUM(monto) FROM pagos_proveedores pp WHERE pp.compra_id = c.id), 0) AS saldo
     FROM compras c JOIN proveedores p ON p.id = c.proveedor_id WHERE c.id = ?`,
  ).get(id);
export const eliminarCompra = (db, id) => sql(db, 'DELETE FROM compras WHERE id = ?').run(id);
export const pagosDeCompra = (db, compraId) =>
  sql(db, 'SELECT COUNT(*) FROM pagos_proveedores WHERE compra_id = ?').pluck().get(compraId);

export function listarCompras(db, { proveedor_id, desde, hasta, pendientes, limite = 300 }) {
  const cond = [];
  const params = { limite };
  if (proveedor_id) {
    cond.push('c.proveedor_id = @proveedor_id');
    params.proveedor_id = proveedor_id;
  }
  if (desde) {
    cond.push('c.fecha >= @desde');
    params.desde = desde;
  }
  if (hasta) {
    cond.push('c.fecha < @hasta');
    params.hasta = hasta;
  }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  return db
    .prepare(
      `SELECT * FROM (
         SELECT c.*, p.razon_social AS proveedor,
           c.total - COALESCE((SELECT SUM(monto) FROM pagos_proveedores pp WHERE pp.compra_id = c.id), 0) AS saldo
         FROM compras c JOIN proveedores p ON p.id = c.proveedor_id ${where}
       ) ${pendientes ? 'WHERE saldo > 0' : ''} ORDER BY fecha DESC, id DESC LIMIT @limite`,
    )
    .all(params);
}

export const insertarPago = (db, p) =>
  sql(
    db,
    `INSERT INTO pagos_proveedores (proveedor_id, compra_id, fecha, monto, medio_pago_id, caja_movimiento_id, notas, creado_en)
     VALUES (@proveedor_id, @compra_id, @fecha, @monto, @medio_pago_id, @caja_movimiento_id, @notas, @creado_en)`,
  ).run(p).lastInsertRowid;
export const obtenerPago = (db, id) =>
  sql(
    db,
    `SELECT pp.*, mp.nombre AS medio, p.razon_social AS proveedor FROM pagos_proveedores pp
     JOIN medios_pago mp ON mp.id = pp.medio_pago_id JOIN proveedores p ON p.id = pp.proveedor_id WHERE pp.id = ?`,
  ).get(id);
export const eliminarPago = (db, id) => sql(db, 'DELETE FROM pagos_proveedores WHERE id = ?').run(id);

export function listarPagos(db, { proveedor_id, desde, hasta, limite = 300 }) {
  const cond = [];
  const params = { limite };
  if (proveedor_id) {
    cond.push('pp.proveedor_id = @proveedor_id');
    params.proveedor_id = proveedor_id;
  }
  if (desde) {
    cond.push('pp.fecha >= @desde');
    params.desde = desde;
  }
  if (hasta) {
    cond.push('pp.fecha < @hasta');
    params.hasta = hasta;
  }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  return db
    .prepare(
      `SELECT pp.*, mp.nombre AS medio, p.razon_social AS proveedor, c.numero_comprobante
       FROM pagos_proveedores pp JOIN medios_pago mp ON mp.id = pp.medio_pago_id
       JOIN proveedores p ON p.id = pp.proveedor_id LEFT JOIN compras c ON c.id = pp.compra_id
       ${where} ORDER BY pp.fecha DESC, pp.id DESC LIMIT @limite`,
    )
    .all(params);
}

export const tieneMovimientos = (db, id) =>
  sql(
    db,
    'SELECT (SELECT COUNT(*) FROM compras WHERE proveedor_id = ?) + (SELECT COUNT(*) FROM pagos_proveedores WHERE proveedor_id = ?)',
  )
    .pluck()
    .get(id, id) > 0;
