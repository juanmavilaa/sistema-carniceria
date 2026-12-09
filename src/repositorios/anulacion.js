import { sql } from '../db/conexion.js';

export const codigoActivo = (db) =>
  sql(db, "SELECT * FROM anulacion_codigos WHERE estado = 'activo' ORDER BY id DESC LIMIT 1").get();

export const hayCodigos = (db) => sql(db, 'SELECT COUNT(*) FROM anulacion_codigos').pluck().get() > 0;

export const revocarActivos = (db, revocado_en) =>
  sql(db, "UPDATE anulacion_codigos SET estado = 'revocado', revocado_en = ? WHERE estado = 'activo'").run(
    revocado_en,
  );

export const insertarCodigo = (db, c) =>
  sql(db, 'INSERT INTO anulacion_codigos (token_hash, creado_en) VALUES (@token_hash, @creado_en)').run(c)
    .lastInsertRowid;

export const historialCodigos = (db) =>
  sql(db, 'SELECT id, creado_en, estado, revocado_en FROM anulacion_codigos ORDER BY id DESC LIMIT 50').all();

/** Ventas anuladas cuya anulación cae en [desde, hasta), con resumen de ítems y medios de pago. */
export const ventasAnuladas = (db, desde, hasta) =>
  sql(
    db,
    `SELECT v.id, v.fecha, v.anulada_en, v.anulada_caja_id, v.anulacion_motivo, v.total, v.caja_id,
       (SELECT GROUP_CONCAT(i.descripcion, ', ') FROM venta_items i WHERE i.venta_id = v.id) AS items,
       (SELECT GROUP_CONCAT(mp.nombre, ' + ') FROM venta_pagos p JOIN medios_pago mp ON mp.id = p.medio_pago_id WHERE p.venta_id = v.id) AS medios
     FROM ventas v WHERE v.estado = 'anulada' AND v.anulada_en >= ? AND v.anulada_en < ?
     ORDER BY v.anulada_en DESC, v.id DESC`,
  ).all(desde, hasta);

/** Intentos fallidos de anulación (código inválido) registrados en la auditoría. */
export const intentosFallidos = (db, desde, hasta) =>
  sql(
    db,
    `SELECT id, fecha, entidad_id AS venta_id, detalle FROM auditoria
     WHERE accion = 'anulacion_codigo_invalido' AND fecha >= ? AND fecha < ? ORDER BY id DESC`,
  ).all(desde, hasta);
