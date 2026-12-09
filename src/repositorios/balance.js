import { sql } from '../db/conexion.js';

// Todas las consultas reciben rango [desde, hasta) con fechas 'YYYY-MM-DD'.

export const ventas = (db, desde, hasta) =>
  sql(
    db,
    `SELECT COUNT(*) AS cantidad, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(descuento_monto), 0) AS descuentos,
       COALESCE(SUM(subtotal), 0) AS subtotal
     FROM ventas WHERE estado = 'completada' AND fecha >= ? AND fecha < ?`,
  ).get(desde, hasta);

export const ventasPorMedio = (db, desde, hasta) =>
  sql(
    db,
    `SELECT mp.id AS medio_pago_id, mp.nombre, COALESCE(SUM(p.monto), 0) AS total, COUNT(DISTINCT v.id) AS cantidad
     FROM venta_pagos p JOIN ventas v ON v.id = p.venta_id JOIN medios_pago mp ON mp.id = p.medio_pago_id
     WHERE v.estado = 'completada' AND v.fecha >= ? AND v.fecha < ?
     GROUP BY mp.id ORDER BY mp.orden`,
  ).all(desde, hasta);

export const ventasPorDia = (db, desde, hasta) =>
  sql(
    db,
    `SELECT substr(fecha, 1, 10) AS dia, COUNT(*) AS cantidad, SUM(total) AS total
     FROM ventas WHERE estado = 'completada' AND fecha >= ? AND fecha < ? GROUP BY dia ORDER BY dia`,
  ).all(desde, hasta);

/** Ventas agrupadas por hora del día (0 a 23), sumando todos los días del rango. */
export const ventasPorHora = (db, desde, hasta) =>
  sql(
    db,
    `SELECT CAST(substr(fecha, 12, 2) AS INTEGER) AS hora, COUNT(*) AS cantidad, SUM(total) AS total
     FROM ventas WHERE estado = 'completada' AND fecha >= ? AND fecha < ? GROUP BY hora ORDER BY hora`,
  ).all(desde, hasta);

/** Lo vendido por categoría de producto: importe (antes de descuentos), gramos de lo vendido por kg y cantidad de ventas. */
export const ventasPorCategoria = (db, desde, hasta) =>
  sql(
    db,
    `SELECT COALESCE(c.nombre, CASE WHEN i.producto_id IS NULL THEN 'Importe manual' ELSE 'Sin categoría' END) AS nombre,
       SUM(i.importe) AS importe,
       COALESCE(SUM(CASE WHEN i.unidad = 'kg' THEN i.cantidad END), 0) AS gramos,
       COUNT(DISTINCT i.venta_id) AS ventas
     FROM venta_items i JOIN ventas v ON v.id = i.venta_id
       LEFT JOIN productos pr ON pr.id = i.producto_id
       LEFT JOIN categorias c ON c.id = pr.categoria_id
     WHERE v.estado = 'completada' AND v.fecha >= ? AND v.fecha < ?
     GROUP BY 1 ORDER BY 2 DESC`,
  ).all(desde, hasta);

export const ranking = (db, desde, hasta, limite) =>
  sql(
    db,
    `SELECT i.producto_id, i.descripcion AS nombre, i.unidad, SUM(i.cantidad) AS cantidad, SUM(i.importe) AS importe,
       COUNT(DISTINCT i.venta_id) AS ventas
     FROM venta_items i JOIN ventas v ON v.id = i.venta_id
     WHERE v.estado = 'completada' AND v.fecha >= ? AND v.fecha < ? AND i.producto_id IS NOT NULL
     GROUP BY i.producto_id ORDER BY importe DESC LIMIT ?`,
  ).all(desde, hasta, limite);

export const kgVendidos = (db, desde, hasta) =>
  sql(
    db,
    `SELECT COALESCE(SUM(i.cantidad), 0) FROM venta_items i JOIN ventas v ON v.id = i.venta_id
     WHERE v.estado = 'completada' AND v.fecha >= ? AND v.fecha < ? AND i.unidad = 'kg'`,
  )
    .pluck()
    .get(desde, hasta);

/** Costo estimado de lo vendido (solo ítems con costo cargado) e importe de esos ítems. */
export const costoVendido = (db, desde, hasta) =>
  sql(
    db,
    `SELECT COALESCE(SUM(CASE WHEN i.unidad = 'kg' THEN (pr.costo * i.cantidad + 500) / 1000 ELSE pr.costo * i.cantidad END), 0) AS costo,
       COALESCE(SUM(i.importe), 0) AS importe
     FROM venta_items i JOIN ventas v ON v.id = i.venta_id JOIN productos pr ON pr.id = i.producto_id
     WHERE v.estado = 'completada' AND v.fecha >= ? AND v.fecha < ? AND pr.costo IS NOT NULL`,
  ).get(desde, hasta);

export const compras = (db, desde, hasta) =>
  sql(
    db,
    'SELECT COUNT(*) AS cantidad, COALESCE(SUM(total), 0) AS total FROM compras WHERE fecha >= ? AND fecha < ?',
  ).get(desde, hasta);

export const pagosProveedores = (db, desde, hasta) =>
  sql(
    db,
    'SELECT COUNT(*) AS cantidad, COALESCE(SUM(monto), 0) AS total FROM pagos_proveedores WHERE fecha >= ? AND fecha < ?',
  ).get(desde, hasta);

export const gastos = (db, desde, hasta) =>
  sql(
    db,
    'SELECT COUNT(*) AS cantidad, COALESCE(SUM(monto), 0) AS total FROM gastos WHERE fecha >= ? AND fecha < ?',
  ).get(desde, hasta);

export const gastosPorCategoria = (db, desde, hasta) =>
  sql(
    db,
    `SELECT c.nombre, SUM(g.monto) AS total FROM gastos g JOIN categorias c ON c.id = g.categoria_id
     WHERE g.fecha >= ? AND g.fecha < ? GROUP BY c.id ORDER BY total DESC`,
  ).all(desde, hasta);

export const gastosPorDia = (db, desde, hasta) =>
  sql(
    db,
    'SELECT substr(fecha, 1, 10) AS dia, SUM(monto) AS total FROM gastos WHERE fecha >= ? AND fecha < ? GROUP BY dia',
  ).all(desde, hasta);

export const anuladas = (db, desde, hasta) =>
  sql(
    db,
    "SELECT COUNT(*) AS cantidad, COALESCE(SUM(total), 0) AS total FROM ventas WHERE estado = 'anulada' AND fecha >= ? AND fecha < ?",
  ).get(desde, hasta);
