// Cálculo de IVA de los comprobantes A y B, y reglas de letra/receptor. Funciones puras (sin base de datos ni red).
// Todos los importes están en centavos; las alícuotas en puntos básicos (2100 = 21 %).
import { cuitValido } from '../lib/cuit.js';

/**
 * Alícuotas que puede tener un producto. Los ids 3, 4, 5, 6, 8 y 9 son los de FEParamGetTiposIva (ARCA).
 * Los ids 1 (no gravado) y 2 (exento) NO son alícuotas de ese servicio: van en ImpTotConc / ImpOpEx del comprobante
 * (manual WSFEv1) y nunca en el array Iva.
 */
export const ALICUOTAS = {
  1: { nombre: 'No gravado', tasa: null, tipo: 'no_gravado' },
  2: { nombre: 'Exento', tasa: null, tipo: 'exento' },
  3: { nombre: '0 %', tasa: 0, tipo: 'gravado' },
  4: { nombre: '10,5 %', tasa: 1050, tipo: 'gravado' },
  5: { nombre: '21 %', tasa: 2100, tipo: 'gravado' },
  6: { nombre: '27 %', tasa: 2700, tipo: 'gravado' },
  8: { nombre: '5 %', tasa: 500, tipo: 'gravado' },
  9: { nombre: '2,5 %', tasa: 250, tipo: 'gravado' },
};
/** Carne y productos de carnicería: 10,5 % hasta que se confirme producto por producto. */
export const ALICUOTA_POR_DEFECTO = 4;
/** Importes manuales (sin producto): 21 %, la alícuota general. */
export const ALICUOTA_IMPORTE_MANUAL = 5;

export const alicuotaValida = (id) => Object.hasOwn(ALICUOTAS, id);

/** Reparte `total` en partes proporcionales a `pesos`, sin perder ni sobrar centavos (mayor resto). */
export function prorratear(total, pesos) {
  const suma = pesos.reduce((s, p) => s + p, 0);
  if (!pesos.length) return [];
  if (suma <= 0) return pesos.map((_, i) => (i === 0 ? total : 0));
  const base = pesos.map((p) => Math.floor((total * p) / suma));
  let resto = total - base.reduce((s, b) => s + b, 0);
  const orden = pesos.map((p, i) => ({ i, r: (total * p) % suma })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; resto > 0; k = (k + 1) % orden.length, resto -= 1) base[orden[k].i] += 1;
  return base;
}

/** Neto contenido en un importe final con IVA incluido: round(total / (1 + a)). */
export const netoDe = (totalConIva, tasa) => Math.round((totalConIva * 10000) / (10000 + tasa));

/**
 * Arma los importes de un comprobante A o B a partir de los ítems vendidos.
 * @param {{ items: Array<{ descripcion: string, cantidad: number, unidad: string, precio_unitario: number,
 *           importe: number, alicuota_id?: number|null, producto_id?: number|null }>, montoFacturar: number }} p
 * `importe` de cada ítem es el de la venta (antes del descuento); `montoFacturar` es lo que se factura, que ya
 * incluye el descuento (y puede ser menos que la venta si una parte se pagó en efectivo). Se prorratea entre los ítems.
 */
export function calcularComprobante({ items, montoFacturar }) {
  const partes = prorratear(
    montoFacturar,
    items.map((i) => i.importe),
  );
  const detalle = items.map((it, idx) => {
    const id = alicuotaValida(it.alicuota_id)
      ? it.alicuota_id
      : it.producto_id
        ? ALICUOTA_POR_DEFECTO
        : ALICUOTA_IMPORTE_MANUAL;
    const a = ALICUOTAS[id];
    const total = partes[idx];
    const neto = a.tipo === 'gravado' ? netoDe(total, a.tasa) : total;
    return {
      descripcion: it.descripcion,
      cantidad: it.cantidad,
      unidad: it.unidad,
      precio_unitario: it.precio_unitario,
      precio_unitario_neto: a.tipo === 'gravado' ? netoDe(it.precio_unitario, a.tasa) : it.precio_unitario,
      alicuota_id: id,
      tasa: a.tasa,
      importe: total,
      neto,
      iva: a.tipo === 'gravado' ? total - neto : 0,
    };
  });

  return { ...agruparPorAlicuota(detalle), importe_total: montoFacturar, items: detalle };
}

/**
 * Totales de un comprobante a partir de ítems que ya tienen su importe final y su `alicuota_id`: agrupa por alícuota,
 * y en cada grupo calcula neto = round(total / (1 + a)) e IVA = total - neto, de modo que neto + IVA = total siempre.
 */
export function agruparPorAlicuota(items) {
  const grupos = new Map();
  for (const d of items) grupos.set(d.alicuota_id, (grupos.get(d.alicuota_id) ?? 0) + d.importe);
  const iva_detalle = [];
  let neto = 0;
  let iva = 0;
  let noGravado = 0;
  let exento = 0;
  for (const [id, total] of [...grupos.entries()].sort((x, y) => x[0] - y[0])) {
    const a = ALICUOTAS[id];
    if (a.tipo === 'no_gravado') noGravado += total;
    else if (a.tipo === 'exento') exento += total;
    else {
      const base = netoDe(total, a.tasa);
      iva_detalle.push({ id, tasa: a.tasa, base, importe: total - base });
      neto += base;
      iva += total - base;
    }
  }
  return {
    importe_total: neto + iva + noGravado + exento,
    importe_neto: neto,
    importe_iva: iva,
    importe_no_gravado: noGravado,
    importe_exento: exento,
    iva_detalle,
  };
}
// ------------------------------------------------------------------ Letra y receptor

/** ¿Es una condición de receptor a la que corresponde Factura A? (inscripto o monotributista). */
export const esReceptorDeFacturaA = (condicion) =>
  condicion === 'responsable_inscripto' || condicion === 'monotributo';

/**
 * Letra del comprobante.
 * - Emisor monotributista: siempre C (como hasta ahora).
 * - Emisor responsable inscripto: A si el receptor es inscripto o monotributista identificado con CUIT; B en el resto.
 */
export function letraParaReceptor(condicionEmisor, receptor) {
  if (condicionEmisor !== 'responsable_inscripto') return 'C';
  return esReceptorDeFacturaA(receptor?.condicion_iva) ? 'A' : 'B';
}

export class ErrorReceptor extends Error {
  constructor(mensaje, codigo = 'RECEPTOR_INVALIDO') {
    super(mensaje);
    this.codigo = codigo;
  }
}

/**
 * Valida y normaliza el receptor. `umbral` (centavos) es el monto desde el que el consumidor final debe identificarse.
 * Devuelve el receptor listo para usar; lanza ErrorReceptor con un mensaje para el usuario si algo no cierra.
 */
export function validarReceptorFiscal({ letra, receptor, total, umbral }) {
  const r = {
    tipo_doc: 'CF',
    nro_doc: null,
    nombre: null,
    condicion_iva: 'consumidor_final',
    ...(receptor ?? {}),
  };
  if (!r.tipo_doc) r.tipo_doc = 'CF';
  if (r.tipo_doc === 'CUIT') {
    r.nro_doc = String(r.nro_doc ?? '').replace(/\D/g, '');
    if (!cuitValido(r.nro_doc))
      throw new ErrorReceptor(
        'El CUIT del cliente no es válido (11 números con dígito verificador correcto).',
      );
  }
  if (r.tipo_doc === 'DNI' && !/^\d{7,8}$/.test(String(r.nro_doc ?? '')))
    throw new ErrorReceptor('El DNI del cliente debe tener 7 u 8 números.');
  if (letra === 'A') {
    if (r.tipo_doc !== 'CUIT' || !esReceptorDeFacturaA(r.condicion_iva))
      throw new ErrorReceptor(
        'Para una Factura A hace falta el CUIT del cliente y que sea Responsable Inscripto o Monotributista.',
      );
  } else if (letra === 'B' || letra === 'C') {
    if (r.tipo_doc === 'CF' && total >= umbral)
      throw new ErrorReceptor(
        'Esta venta supera el monto desde el que hay que identificar al cliente (DNI o CUIT).',
        'RECEPTOR_REQUERIDO',
      );
    if (esReceptorDeFacturaA(r.condicion_iva) && letra === 'B' && r.tipo_doc !== 'CUIT')
      r.condicion_iva = 'consumidor_final';
  }
  return r;
}
