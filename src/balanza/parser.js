// Parser genérico y configurable de etiquetas EAN-13 de balanza.
// No asume ningún formato fijo: todo sale del objeto `formato`.
//
// formato = {
//   longitud: 13,
//   prefijos: ['20', '21', ...],      // inicios válidos del código (todos del mismo largo)
//   plu:   { inicio: 2, largo: 5 },     // posición (desde 0) y largo del PLU
//   valor: { inicio: 7, largo: 5 },     // posición y largo del valor (peso o importe)
//   tipo_valor: 'peso' | 'importe',
//   decimales: 3,                       // decimales del valor (peso en kg o importe en pesos)
//   validar_digito: true,               // validar el dígito verificador EAN-13 (último dígito)
// }

/** Dígito verificador EAN-13 para los primeros 12 dígitos. */
export function digitoVerificadorEan13(doce) {
  let suma = 0;
  for (let i = 0; i < 12; i++) suma += Number(doce[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (suma % 10)) % 10;
}

/** Completa un código de 12 dígitos con su dígito verificador. */
export function completarEan13(doce) {
  return `${doce}${digitoVerificadorEan13(doce)}`;
}

/** Revisa que un formato sea coherente. Devuelve una lista de errores (vacía si está bien). */
export function validarFormato(formato) {
  const errores = [];
  if (!formato || typeof formato !== 'object') return ['No hay un formato de etiqueta configurado.'];
  const { longitud, prefijos, plu, valor, tipo_valor: tipo, decimales } = formato;
  if (!Number.isInteger(longitud) || longitud < 8 || longitud > 18) {
    errores.push('El largo del código debe estar entre 8 y 18.');
  }
  if (!Array.isArray(prefijos) || prefijos.length === 0) {
    errores.push('Indicá al menos un prefijo válido (por ejemplo 20).');
  } else {
    if (prefijos.some((p) => !/^\d{1,4}$/.test(String(p)))) {
      errores.push('Los prefijos deben ser números de 1 a 4 dígitos.');
    }
    if (new Set(prefijos.map((p) => String(p).length)).size > 1) {
      errores.push('Todos los prefijos deben tener el mismo largo.');
    }
  }
  const largoPrefijo = Array.isArray(prefijos) && prefijos.length ? String(prefijos[0]).length : 0;
  for (const [nombre, parte] of [
    ['PLU', plu],
    ['valor', valor],
  ]) {
    if (!parte || !Number.isInteger(parte.inicio) || !Number.isInteger(parte.largo) || parte.largo < 1) {
      errores.push(`La posición del ${nombre} no es válida.`);
      continue;
    }
    if (parte.inicio < largoPrefijo) errores.push(`El ${nombre} no puede empezar dentro del prefijo.`);
    const finMaximo = formato.validar_digito ? longitud - 1 : longitud;
    if (parte.inicio + parte.largo > finMaximo) errores.push(`El ${nombre} se pasa del largo del código.`);
  }
  if (plu && valor && Number.isInteger(plu.inicio) && Number.isInteger(valor.inicio)) {
    const solapan = plu.inicio < valor.inicio + valor.largo && valor.inicio < plu.inicio + plu.largo;
    if (solapan) errores.push('El PLU y el valor no pueden superponerse.');
  }
  if (!['peso', 'importe'].includes(tipo)) errores.push('El tipo de valor debe ser "peso" o "importe".');
  if (!Number.isInteger(decimales) || decimales < 0 || decimales > 4) {
    errores.push('Los decimales deben estar entre 0 y 4.');
  }
  return errores;
}

function escalar(crudo, decimales, decimalesDestino) {
  if (decimales <= decimalesDestino) return crudo * 10 ** (decimalesDestino - decimales);
  return Math.round(crudo / 10 ** (decimales - decimalesDestino));
}

/**
 * Interpreta un código según el formato.
 * Devuelve { coincide, valido, errores, partes, plu, valor_crudo, gramos, importe, digito_leido, digito_esperado }.
 * `coincide` indica si el código tiene la forma de una etiqueta de balanza (largo y prefijo);
 * si no coincide, la caja lo busca como código de barras común.
 */
export function interpretarEtiqueta(codigo, formato) {
  const texto = String(codigo ?? '').trim();
  const resultado = { coincide: false, valido: false, errores: [], partes: [], codigo: texto };
  const erroresFormato = validarFormato(formato);
  if (erroresFormato.length) {
    resultado.errores = erroresFormato;
    return resultado;
  }
  if (!/^\d+$/.test(texto) || texto.length !== formato.longitud) {
    resultado.errores.push(`El código debe tener ${formato.longitud} dígitos.`);
    return resultado;
  }
  const prefijo = formato.prefijos.find((p) => texto.startsWith(String(p)));
  if (!prefijo) {
    resultado.errores.push(
      `El código no empieza con un prefijo de balanza (${formato.prefijos.join(', ')}).`,
    );
    return resultado;
  }
  resultado.coincide = true;
  const largoPrefijo = String(prefijo).length;
  const tomar = (inicio, largo) => texto.slice(inicio, inicio + largo);
  resultado.partes.push({ nombre: 'Prefijo', inicio: 0, largo: largoPrefijo, texto: tomar(0, largoPrefijo) });
  resultado.partes.push({
    nombre: 'PLU',
    inicio: formato.plu.inicio,
    largo: formato.plu.largo,
    texto: tomar(formato.plu.inicio, formato.plu.largo),
  });
  resultado.partes.push({
    nombre: formato.tipo_valor === 'peso' ? 'Peso' : 'Importe',
    inicio: formato.valor.inicio,
    largo: formato.valor.largo,
    texto: tomar(formato.valor.inicio, formato.valor.largo),
  });
  resultado.plu = Number(tomar(formato.plu.inicio, formato.plu.largo));
  resultado.valor_crudo = Number(tomar(formato.valor.inicio, formato.valor.largo));
  if (formato.tipo_valor === 'peso') resultado.gramos = escalar(resultado.valor_crudo, formato.decimales, 3);
  else resultado.importe = escalar(resultado.valor_crudo, formato.decimales, 2);

  if (formato.validar_digito) {
    const ultimo = formato.longitud - 1;
    resultado.partes.push({ nombre: 'Dígito verificador', inicio: ultimo, largo: 1, texto: texto[ultimo] });
    resultado.digito_leido = Number(texto[ultimo]);
    if (formato.longitud === 13) {
      resultado.digito_esperado = digitoVerificadorEan13(texto.slice(0, 12));
      if (resultado.digito_esperado !== resultado.digito_leido) {
        resultado.errores.push(
          'El dígito verificador no coincide: la etiqueta puede estar mal leída. Volvé a escanearla.',
        );
      }
    }
  }
  if (formato.tipo_valor === 'peso' && resultado.gramos <= 0)
    resultado.errores.push('La etiqueta indica peso cero.');
  if (formato.tipo_valor === 'importe' && resultado.importe <= 0) {
    resultado.errores.push('La etiqueta indica importe cero.');
  }
  resultado.valido = resultado.errores.length === 0;
  return resultado;
}
