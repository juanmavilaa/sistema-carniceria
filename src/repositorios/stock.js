import { sql } from '../db/conexion.js';

export const insertarMovimiento = (db, m) =>
  sql(
    db,
    `INSERT INTO movimientos_stock (producto_id, fecha, tipo, cantidad, stock_resultante, motivo, referencia_tipo, referencia_id)
     VALUES (@producto_id, @fecha, @tipo, @cantidad, @stock_resultante, @motivo, @referencia_tipo, @referencia_id)`,
  ).run({ motivo: null, referencia_tipo: null, referencia_id: null, ...m }).lastInsertRowid;

export const movimientosDeProducto = (db, productoId, limite = 300) =>
  sql(db, 'SELECT * FROM movimientos_stock WHERE producto_id = ? ORDER BY id DESC LIMIT ?').all(
    productoId,
    limite,
  );

export const sumaMovimientos = (db, productoId) =>
  sql(db, 'SELECT COALESCE(SUM(cantidad), 0) FROM movimientos_stock WHERE producto_id = ?')
    .pluck()
    .get(productoId);

export const listarMovimientos = (db, { desde, hasta, tipo, limite = 500 }) => {
  const cond = ['m.fecha >= @desde', 'm.fecha < @hasta'];
  if (tipo) cond.push('m.tipo = @tipo');
  return db
    .prepare(
      `SELECT m.*, p.nombre AS producto, p.unidad FROM movimientos_stock m JOIN productos p ON p.id = m.producto_id
       WHERE ${cond.join(' AND ')} ORDER BY m.id DESC LIMIT @limite`,
    )
    .all({ desde, hasta, tipo, limite });
};

/** Productos cuyo stock actual no coincide con la suma de sus movimientos. */
export const diferenciasIntegridad = (db) =>
  sql(
    db,
    `SELECT p.id, p.nombre, p.stock_actual, COALESCE(SUM(m.cantidad), 0) AS suma
     FROM productos p LEFT JOIN movimientos_stock m ON m.producto_id = p.id
     GROUP BY p.id HAVING p.stock_actual <> suma`,
  ).all();
