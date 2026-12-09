// Código de barras Code 128 (juego B: letras, números y signos) dibujado como SVG, sin librerías ni internet.

// Anchos de barra/espacio de cada símbolo (valores 0 a 105) y del símbolo de fin.
const PATRONES = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 ' +
  '123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 ' +
  '232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 ' +
  '313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 ' +
  '111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 ' +
  '114311 411113 411311 113141 114131 311141 411131 211412 211214 211232'
).split(' ');
const FIN = '2331112';
const INICIO_B = 104;

/** Devuelve el SVG (texto) del código de barras. Solo admite caracteres ASCII imprimibles. */
export function code128Svg(texto, { modulo = 2, alto = 110 } = {}) {
  const valores = [INICIO_B];
  for (const c of String(texto)) {
    const v = c.charCodeAt(0) - 32;
    if (v < 0 || v > 94) throw new Error('El código tiene caracteres no válidos para Code 128.');
    valores.push(v);
  }
  const control = valores.reduce((s, v, i) => s + (i === 0 ? v : v * i), 0) % 103;
  valores.push(control);
  const anchos = valores.map((v) => PATRONES[v]).join('') + FIN;
  const margen = 10 * modulo;
  let x = margen;
  let barras = '';
  [...anchos].forEach((a, i) => {
    const w = Number(a) * modulo;
    if (i % 2 === 0) barras += `<rect x="${x}" y="0" width="${w}" height="${alto}"/>`;
    x += w;
  });
  const ancho = x + margen;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img" aria-label="Código de barras" shape-rendering="crispEdges"><rect width="${ancho}" height="${alto}" fill="#fff"/><g fill="#000">${barras}</g></svg>`;
}
