// Utilidades de dinero, peso y porcentajes. Compartidas entre servidor y navegador.
// Dinero en centavos, peso en gramos, porcentajes en puntos básicos (1% = 100). Siempre enteros.

function separarMiles(entero) {
  return String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 1234567 → "$ 12.345,67" */
export function formatearPesos(centavos) {
  const n = Math.round(Number(centavos) || 0);
  const signo = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const enteros = Math.floor(abs / 100);
  const decimales = String(abs % 100).padStart(2, '0');
  return `${signo}$ ${separarMiles(enteros)},${decimales}`;
}

/** Igual que formatearPesos pero sin el signo $ (para tablas y exportaciones). */
export function formatearNumeroPesos(centavos) {
  return formatearPesos(centavos).replace('$ ', '');
}

/**
 * Interpreta un importe escrito por una persona ("12.345,67", "12345.5", "$ 1.000") y devuelve centavos.
 * Devuelve null si no se puede interpretar.
 */
export function parsearPesos(texto) {
  if (typeof texto === 'number') return Number.isFinite(texto) ? Math.round(texto * 100) : null;
  if (typeof texto !== 'string') return null;
  let t = texto.replace(/[$\s]/g, '').trim();
  if (!t) return null;
  const negativo = t.startsWith('-');
  if (negativo) t = t.slice(1);
  if (t.includes(',')) {
    t = t.replace(/\./g, '').replace(',', '.');
  } else if (t.includes('.')) {
    const partes = t.split('.');
    const ultima = partes[partes.length - 1];
    // "12.345" o "1.234.567": puntos como separador de miles
    if (partes.length > 2 || ultima.length === 3) t = partes.join('');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [ent, dec = ''] = t.split('.');
  const centavos = Number(ent) * 100 + Number(dec.padEnd(2, '0'));
  return negativo ? -centavos : centavos;
}

/** 1250 → "1,250 kg" */
export function formatearKg(gramos) {
  const n = Math.round(Number(gramos) || 0);
  const signo = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return `${signo}${separarMiles(Math.floor(abs / 1000))},${String(abs % 1000).padStart(3, '0')} kg`;
}

/** Formatea una cantidad según la unidad del producto. */
export function formatearCantidad(cantidad, unidad) {
  if (unidad === 'kg') return formatearKg(cantidad);
  const n = Math.round(Number(cantidad) || 0);
  return `${n < 0 ? '-' : ''}${separarMiles(Math.abs(n))} u.`;
}

/** "1,25" o "1.25" (kg) → 1250 gramos. Devuelve null si no es válido. */
export function parsearKg(texto) {
  if (typeof texto === 'number') return Number.isFinite(texto) ? Math.round(texto * 1000) : null;
  if (typeof texto !== 'string') return null;
  const t = texto.replace(/\s|kg/gi, '').replace(',', '.');
  if (!/^-?\d+(\.\d{1,3})?$/.test(t)) return null;
  const negativo = t.startsWith('-');
  const [ent, dec = ''] = t.replace('-', '').split('.');
  const gramos = Number(ent) * 1000 + Number(dec.padEnd(3, '0'));
  return negativo ? -gramos : gramos;
}

/** "7,5" → 750 puntos básicos. */
export function parsearPorcentaje(texto) {
  if (typeof texto === 'number') return Number.isFinite(texto) ? Math.round(texto * 100) : null;
  if (typeof texto !== 'string') return null;
  const t = texto.replace(/[\s%]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** 750 → "7,5 %" */
export function formatearPorcentaje(bp) {
  const n = Number(bp) || 0;
  const texto = (n / 100)
    .toFixed(2)
    .replace(/\.?0+$/, '')
    .replace('.', ',');
  return `${texto} %`;
}

/**
 * Redondea un precio en centavos al múltiplo configurado.
 * @param {number} centavos
 * @param {{modo: 'ninguno'|'arriba'|'abajo'|'cercano', multiplo: number}} regla multiplo en centavos
 */
export function redondearPrecio(centavos, regla) {
  const modo = regla?.modo ?? 'ninguno';
  const multiplo = Math.round(Number(regla?.multiplo) || 0);
  if (modo === 'ninguno' || multiplo <= 1) return Math.round(centavos);
  const cociente = centavos / multiplo;
  let n;
  if (modo === 'arriba') n = Math.ceil(cociente - 1e-9);
  else if (modo === 'abajo') n = Math.floor(cociente + 1e-9);
  else n = Math.round(cociente);
  return n * multiplo;
}
