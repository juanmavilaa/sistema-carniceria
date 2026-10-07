// Cálculos de venta compartidos entre servidor y navegador (todo en enteros).

/** Importe de un ítem. Para productos por kg, precio es por kg y cantidad en gramos. */
export function importeItem(precio, cantidad, unidad) {
  if (unidad === 'kg') return Math.round((precio * cantidad) / 1000);
  return precio * cantidad;
}

/** Gramos que corresponden a un importe dado un precio por kg. */
export function gramosDesdeImporte(importe, precioKg) {
  if (!precioKg || precioKg <= 0) return 0;
  return Math.round((importe * 1000) / precioKg);
}

/**
 * Monto de descuento en centavos.
 * @param {number} subtotal
 * @param {{tipo: 'porcentaje'|'monto', valor: number}|null} descuento porcentaje en puntos básicos.
 */
export function montoDescuento(subtotal, descuento) {
  if (!descuento || !descuento.valor || descuento.valor <= 0) return 0;
  const monto =
    descuento.tipo === 'porcentaje'
      ? Math.round((subtotal * descuento.valor) / 10000)
      : Math.round(descuento.valor);
  return Math.min(Math.max(monto, 0), subtotal);
}

/** Subtotal, descuento y total de una lista de ítems con `importe`. */
export function calcularTotales(items, descuento) {
  const subtotal = items.reduce((s, it) => s + it.importe, 0);
  const descuentoMonto = montoDescuento(subtotal, descuento);
  return { subtotal, descuento: descuentoMonto, total: subtotal - descuentoMonto };
}

/** Porcentaje efectivo (en puntos básicos) que representa un descuento sobre el subtotal. */
export function porcentajeEfectivo(subtotal, descuentoMonto) {
  if (!subtotal) return 0;
  return Math.round((descuentoMonto * 10000) / subtotal);
}

/**
 * Analiza los pagos ingresados para un total.
 * Cada pago: { medio_pago_id, es_efectivo, monto } donde monto es lo que entregó el cliente.
 * Solo el efectivo puede superar lo que falta (genera vuelto).
 * Devuelve { pagado, falta, vuelto, valido, error, aplicados } donde aplicados reparte el vuelto
 * descontándolo de los pagos en efectivo.
 */
export function analizarPagos(total, pagos) {
  const lista = (pagos ?? []).filter((p) => p && p.monto > 0);
  const pagado = lista.reduce((s, p) => s + p.monto, 0);
  const noEfectivo = lista.filter((p) => !p.es_efectivo).reduce((s, p) => s + p.monto, 0);
  const falta = Math.max(total - pagado, 0);
  const vuelto = Math.max(pagado - total, 0);
  let error = null;
  if (noEfectivo > total) error = 'Los pagos con tarjeta, transferencia o QR no pueden superar el total.';
  else if (falta > 0) error = 'Todavía falta cobrar parte del total.';
  let restante = vuelto;
  const aplicados = lista.map((p) => {
    let monto = p.monto;
    let vueltoPago = 0;
    if (p.es_efectivo && restante > 0) {
      vueltoPago = Math.min(restante, monto);
      monto -= vueltoPago;
      restante -= vueltoPago;
    }
    return { ...p, recibido: p.monto, monto, vuelto: vueltoPago };
  });
  return {
    pagado,
    falta,
    vuelto: error ? 0 : vuelto,
    valido: !error,
    error,
    aplicados: aplicados.filter((p) => p.monto > 0),
  };
}
