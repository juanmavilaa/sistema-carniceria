import { sql } from '../db/conexion.js';

export const abierta = (db) => sql(db, "SELECT * FROM cajas WHERE estado = 'abierta'").get();
export const obtener = (db, id) => sql(db, 'SELECT * FROM cajas WHERE id = ?').get(id);

export const insertar = (db, c) =>
  sql(
    db,
    "INSERT INTO cajas (abierta_en, fondo_inicial, estado, observaciones) VALUES (@abierta_en, @fondo_inicial, 'abierta', @observaciones)",
  ).run(c).lastInsertRowid;

export const cerrar = (db, id, c) =>
  sql(
    db,
    "UPDATE cajas SET estado = 'cerrada', cerrada_en = @cerrada_en, diferencia_total = @diferencia_total, observaciones = @observaciones WHERE id = @id",
  ).run({ ...c, id });

export const insertarMovimiento = (db, m) =>
  sql(
    db,
    `INSERT INTO caja_movimientos (caja_id, fecha, tipo, medio_pago_id, monto, descripcion, referencia_tipo, referencia_id)
     VALUES (@caja_id, @fecha, @tipo, @medio_pago_id, @monto, @descripcion, @referencia_tipo, @referencia_id)`,
  ).run({ descripcion: null, referencia_tipo: null, referencia_id: null, ...m }).lastInsertRowid;

export const obtenerMovimiento = (db, id) => sql(db, 'SELECT * FROM caja_movimientos WHERE id = ?').get(id);

export const movimientos = (db, cajaId) =>
  sql(
    db,
    `SELECT m.*, mp.nombre AS medio FROM caja_movimientos m JOIN medios_pago mp ON mp.id = m.medio_pago_id
     WHERE m.caja_id = ? ORDER BY m.id`,
  ).all(cajaId);

export const esperadoPorMedio = (db, cajaId) =>
  sql(
    db,
    `SELECT mp.id AS medio_pago_id, mp.nombre, mp.es_efectivo, mp.activo,
       COALESCE(SUM(m.monto), 0) AS esperado,
       COALESCE(SUM(CASE WHEN m.tipo = 'venta' THEN m.monto END), 0) AS ventas,
       COUNT(m.id) AS movimientos
     FROM medios_pago mp LEFT JOIN caja_movimientos m ON m.medio_pago_id = mp.id AND m.caja_id = ?
     GROUP BY mp.id ORDER BY mp.orden, mp.id`,
  ).all(cajaId);

export const totalesPorTipo = (db, cajaId) =>
  sql(
    db,
    'SELECT tipo, COALESCE(SUM(monto), 0) AS total, COUNT(*) AS cantidad FROM caja_movimientos WHERE caja_id = ? GROUP BY tipo',
  ).all(cajaId);

export const insertarArqueo = (db, a) =>
  sql(
    db,
    'INSERT INTO caja_arqueos (caja_id, medio_pago_id, esperado, contado, diferencia) VALUES (@caja_id, @medio_pago_id, @esperado, @contado, @diferencia)',
  ).run(a);

export const arqueos = (db, cajaId) =>
  sql(
    db,
    `SELECT a.*, mp.nombre FROM caja_arqueos a JOIN medios_pago mp ON mp.id = a.medio_pago_id WHERE a.caja_id = ? ORDER BY mp.orden`,
  ).all(cajaId);

export const historial = (db, limite, desde) =>
  sql(
    db,
    `SELECT c.*,
       (SELECT COUNT(*) FROM ventas v WHERE v.caja_id = c.id AND v.estado = 'completada') AS cantidad_ventas,
       (SELECT COALESCE(SUM(v.total), 0) FROM ventas v WHERE v.caja_id = c.id AND v.estado = 'completada') AS total_ventas
     FROM cajas c ORDER BY c.id DESC LIMIT ? OFFSET ?`,
  ).all(limite, desde);

export const asignarReferencia = (db, movimientoId, referenciaId) =>
  sql(db, 'UPDATE caja_movimientos SET referencia_id = ? WHERE id = ?').run(referenciaId, movimientoId);

export const ventasDeCaja = (db, cajaId) =>
  sql(
    db,
    "SELECT COUNT(*) AS cantidad, COALESCE(SUM(total), 0) AS total FROM ventas WHERE caja_id = ? AND estado = 'completada'",
  ).get(cajaId);

export const pagosDeVentasDeCaja = (db, cajaId) =>
  sql(
    db,
    'SELECT COALESCE(SUM(p.monto), 0) FROM venta_pagos p JOIN ventas v ON v.id = p.venta_id WHERE v.caja_id = ?',
  )
    .pluck()
    .get(cajaId);
