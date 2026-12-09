import { sql } from '../db/conexion.js';

export const insertarVenta = (db, v) =>
  sql(
    db,
    `INSERT INTO ventas (caja_id, fecha, estado, subtotal, descuento_tipo, descuento_valor, descuento_monto, total, estado_fiscal,
       receptor_tipo_doc, receptor_nro_doc, receptor_nombre, receptor_condicion_iva)
     VALUES (@caja_id, @fecha, 'completada', @subtotal, @descuento_tipo, @descuento_valor, @descuento_monto, @total, 'no_facturada',
       @receptor_tipo_doc, @receptor_nro_doc, @receptor_nombre, @receptor_condicion_iva)`,
  ).run(v).lastInsertRowid;

export const insertarItem = (db, i) =>
  sql(
    db,
    `INSERT INTO venta_items (venta_id, producto_id, descripcion, unidad, cantidad, precio_unitario, importe, origen, codigo_leido, alicuota_iva)
     VALUES (@venta_id, @producto_id, @descripcion, @unidad, @cantidad, @precio_unitario, @importe, @origen, @codigo_leido, @alicuota_iva)`,
  ).run({ alicuota_iva: null, ...i }).lastInsertRowid;

export const insertarPago = (db, p) =>
  sql(
    db,
    'INSERT INTO venta_pagos (venta_id, medio_pago_id, monto, recibido, vuelto) VALUES (@venta_id, @medio_pago_id, @monto, @recibido, @vuelto)',
  ).run(p).lastInsertRowid;

export const obtener = (db, id) => sql(db, 'SELECT * FROM ventas WHERE id = ?').get(id);
export const items = (db, ventaId) =>
  sql(db, 'SELECT * FROM venta_items WHERE venta_id = ? ORDER BY id').all(ventaId);
export const pagos = (db, ventaId) =>
  sql(
    db,
    `SELECT p.*, mp.nombre AS medio, mp.es_efectivo FROM venta_pagos p JOIN medios_pago mp ON mp.id = p.medio_pago_id
     WHERE p.venta_id = ? ORDER BY p.id`,
  ).all(ventaId);

export const marcarAnulada = (db, id, a) =>
  sql(
    db,
    "UPDATE ventas SET estado = 'anulada', anulada_en = @anulada_en, anulada_caja_id = @anulada_caja_id, anulacion_motivo = @motivo WHERE id = @id AND estado = 'completada'",
  ).run({ ...a, id }).changes;

export const actualizarEstadoFiscal = (db, id, estado, error = null) =>
  sql(db, 'UPDATE ventas SET estado_fiscal = ?, fiscal_error = ? WHERE id = ?').run(estado, error, id);

export const actualizarReceptor = (db, id, r) =>
  sql(
    db,
    `UPDATE ventas SET receptor_tipo_doc = @receptor_tipo_doc, receptor_nro_doc = @receptor_nro_doc,
       receptor_nombre = @receptor_nombre, receptor_condicion_iva = @receptor_condicion_iva WHERE id = @id`,
  ).run({ ...r, id });

export function listar(db, { desde, hasta, caja_id, estado, estados_fiscales, limite = 300, offset = 0 }) {
  const cond = [];
  const params = { limite, offset };
  if (desde) {
    cond.push('v.fecha >= @desde');
    params.desde = desde;
  }
  if (hasta) {
    cond.push('v.fecha < @hasta');
    params.hasta = hasta;
  }
  if (caja_id) {
    cond.push('v.caja_id = @caja_id');
    params.caja_id = caja_id;
  }
  if (estado) {
    cond.push('v.estado = @estado');
    params.estado = estado;
  }
  if (estados_fiscales?.length) {
    cond.push(`v.estado_fiscal IN (${estados_fiscales.map((_, i) => `@ef${i}`).join(', ')})`);
    estados_fiscales.forEach((e, i) => (params[`ef${i}`] = e));
  }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  return db
    .prepare(
      `SELECT v.*,
         (SELECT COUNT(*) FROM venta_items i WHERE i.venta_id = v.id) AS cantidad_items,
         (SELECT GROUP_CONCAT(mp.nombre, ' + ') FROM venta_pagos p JOIN medios_pago mp ON mp.id = p.medio_pago_id WHERE p.venta_id = v.id) AS medios
       FROM ventas v ${where} ORDER BY v.id DESC LIMIT @limite OFFSET @offset`,
    )
    .all(params);
}

// Ventas suspendidas
export const insertarSuspendida = (db, s) =>
  sql(
    db,
    'INSERT INTO ventas_suspendidas (creada_en, descripcion, total, datos) VALUES (@creada_en, @descripcion, @total, @datos)',
  ).run(s).lastInsertRowid;
export const listarSuspendidas = (db) =>
  sql(db, 'SELECT id, creada_en, descripcion, total, datos FROM ventas_suspendidas ORDER BY id').all();
export const obtenerSuspendida = (db, id) => sql(db, 'SELECT * FROM ventas_suspendidas WHERE id = ?').get(id);
export const eliminarSuspendida = (db, id) =>
  sql(db, 'DELETE FROM ventas_suspendidas WHERE id = ?').run(id).changes;

// Comprobantes
export const insertarComprobante = (db, c) =>
  sql(
    db,
    `INSERT INTO comprobantes (venta_id, clase, tipo_comprobante, letra, punto_venta, numero, fecha_emision, importe_total, importe_neto,
       importe_iva, receptor_tipo_doc, receptor_nro_doc, receptor_nombre, receptor_condicion_iva, estado, simulado, comprobante_asociado_id, creado_en,
       ambiente, iva_detalle, items_detalle, importe_no_gravado, importe_exento, cliente_id)
     VALUES (@venta_id, @clase, @tipo_comprobante, @letra, @punto_venta, NULL, @fecha_emision, @importe_total, @importe_neto,
       @importe_iva, @receptor_tipo_doc, @receptor_nro_doc, @receptor_nombre, @receptor_condicion_iva, 'pendiente', 0, @comprobante_asociado_id, @creado_en,
       @ambiente, @iva_detalle, @items_detalle, @importe_no_gravado, @importe_exento, @cliente_id)`,
  ).run({
    comprobante_asociado_id: null,
    ambiente: null,
    iva_detalle: null,
    items_detalle: null,
    importe_no_gravado: 0,
    importe_exento: 0,
    cliente_id: null,
    ...c,
  }).lastInsertRowid;

export const autorizarComprobante = (db, id, r) =>
  sql(
    db,
    `UPDATE comprobantes SET estado = 'autorizado', numero = @numero, cae = @cae, cae_vencimiento = @cae_vencimiento,
       qr_datos = @qr_datos, simulado = @simulado, respuesta = @respuesta, solicitud = @solicitud, error = NULL WHERE id = @id`,
  ).run({ solicitud: null, ...r, id });

/** `estado`: 'rechazado' (ARCA lo rechazó) o 'error' (no se pudo comunicar / error técnico). */
export const fallarComprobante = (db, id, error, estado = 'error') =>
  sql(db, 'UPDATE comprobantes SET estado = ?, error = ? WHERE id = ?').run(estado, error, id);
export const eliminarComprobante = (db, id) => sql(db, 'DELETE FROM comprobantes WHERE id = ?').run(id);

export const comprobantesDeVenta = (db, ventaId) =>
  sql(db, 'SELECT * FROM comprobantes WHERE venta_id = ? ORDER BY id').all(ventaId);

export const ultimoNumeroComprobante = (db, puntoVenta, tipo) =>
  sql(
    db,
    "SELECT COALESCE(MAX(numero), 0) FROM comprobantes WHERE punto_venta = ? AND tipo_comprobante = ? AND estado = 'autorizado'",
  )
    .pluck()
    .get(puntoVenta, tipo);

export const contarPendientesFiscales = (db) =>
  sql(
    db,
    "SELECT COUNT(*) FROM ventas WHERE estado = 'completada' AND estado_fiscal IN ('pendiente', 'error')",
  )
    .pluck()
    .get();

// Cambio de método de pago
export const actualizarPagoMedio = (db, pagoId, p) =>
  sql(
    db,
    'UPDATE venta_pagos SET medio_pago_id = @medio_pago_id, recibido = @recibido, vuelto = @vuelto WHERE id = @id',
  ).run({
    ...p,
    id: pagoId,
  });

/** Pasa al medio nuevo UN movimiento de caja de la venta (el que corresponde a ese pago). Devuelve los cambios. */
export const moverMovimientoDeVenta = (db, ventaId, { medio_anterior_id, medio_nuevo_id, monto }) =>
  sql(
    db,
    `UPDATE caja_movimientos SET medio_pago_id = @medio_nuevo_id
     WHERE id = (SELECT id FROM caja_movimientos WHERE tipo = 'venta' AND referencia_tipo = 'venta'
       AND referencia_id = @venta_id AND medio_pago_id = @medio_anterior_id AND monto = @monto ORDER BY id LIMIT 1)`,
  ).run({ venta_id: ventaId, medio_anterior_id, medio_nuevo_id, monto }).changes;

export const insertarCambioPago = (db, c) =>
  sql(
    db,
    `INSERT INTO ventas_cambios_pago (venta_id, venta_pago_id, medio_anterior_id, medio_nuevo_id, monto, fecha, caja_id, terminal)
     VALUES (@venta_id, @venta_pago_id, @medio_anterior_id, @medio_nuevo_id, @monto, @fecha, @caja_id, @terminal)`,
  ).run(c).lastInsertRowid;

export const cambiosPago = (db, ventaId) =>
  sql(
    db,
    `SELECT c.*, a.nombre AS medio_anterior, n.nombre AS medio_nuevo FROM ventas_cambios_pago c
     JOIN medios_pago a ON a.id = c.medio_anterior_id JOIN medios_pago n ON n.id = c.medio_nuevo_id
     WHERE c.venta_id = ? ORDER BY c.id`,
  ).all(ventaId);
/** Alícuota actual de cada producto (para ventas anteriores a la columna licuota_iva de venta_items). */
export const alicuotasDeProductos = (db, ids) => {
  const filas = ids.length
    ? db
        .prepare(`SELECT id, alicuota_iva FROM productos WHERE id IN (${ids.map(() => '?').join(',')})`)
        .all(...ids)
    : [];
  return new Map(filas.map((f) => [f.id, f.alicuota_iva]));
};
