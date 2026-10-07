/** Valida un CUIT/CUIL argentino (11 dígitos con dígito verificador). Acepta guiones. */
export function cuitValido(texto) {
  const digitos = String(texto ?? '').replace(/[-\s]/g, '');
  if (!/^\d{11}$/.test(digitos)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((s, p, i) => s + p * Number(digitos[i]), 0);
  let verificador = 11 - (suma % 11);
  if (verificador === 11) verificador = 0;
  if (verificador === 10) verificador = 9;
  return verificador === Number(digitos[10]);
}

export const limpiarCuit = (texto) => String(texto ?? '').replace(/[-\s]/g, '');
