import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  completarEan13,
  digitoVerificadorEan13,
  interpretarEtiqueta,
  validarFormato,
} from '../../src/balanza/parser.js';
import { obtenerPreset, PRESETS_BALANZA } from '../../src/balanza/presets.js';
import { crearProducto, limpiarTemporales, nuevoContexto } from '../ayudantes/contexto.js';
import { after } from 'node:test';

after(limpiarTemporales);

const peso5 = obtenerPreset('generico_peso_plu5').formato;
const importe5 = obtenerPreset('generico_importe_plu5').formato;
const importe4 = obtenerPreset('generico_importe_plu4').formato;

test('dígito verificador EAN-13', () => {
  assert.equal(digitoVerificadorEan13('779000100001'), 9);
  assert.equal(completarEan13('200000101234'), '2000001012345');
  assert.equal(digitoVerificadorEan13('400638133393'), 1); // EAN conocido 4006381333931
});

test('etiqueta de peso válida', () => {
  const r = interpretarEtiqueta(completarEan13('210004201250'), peso5);
  assert.equal(r.coincide, true);
  assert.equal(r.valido, true);
  assert.equal(r.plu, 42);
  assert.equal(r.gramos, 1250);
  assert.equal(r.importe, undefined);
  assert.deepEqual(
    r.partes.map((p) => [p.nombre, p.texto]),
    [
      ['Prefijo', '21'],
      ['PLU', '00042'],
      ['Peso', '01250'],
      ['Dígito verificador', r.codigo[12]],
    ],
  );
});

test('etiqueta de importe válida', () => {
  const r = interpretarEtiqueta(completarEan13('200001512345'), importe5);
  assert.equal(r.valido, true);
  assert.equal(r.plu, 15);
  assert.equal(r.importe, 1234500); // $12.345 sin decimales
  const r4 = interpretarEtiqueta(completarEan13('200015123456'), importe4);
  assert.equal(r4.plu, 15);
  assert.equal(r4.importe, 12345600);
});

test('decimales del valor', () => {
  const conDecimales = { ...importe5, decimales: 2 };
  assert.equal(interpretarEtiqueta(completarEan13('200001512345'), conDecimales).importe, 12345);
  const tresDecimales = { ...importe5, decimales: 3 };
  assert.equal(interpretarEtiqueta(completarEan13('200001512345'), tresDecimales).importe, 1235);
  const pesoGramosCrudos = { ...peso5, decimales: 4 };
  assert.equal(interpretarEtiqueta(completarEan13('200001012345'), pesoGramosCrudos).gramos, 1235);
  const pesoDosDecimales = { ...peso5, decimales: 2 };
  assert.equal(interpretarEtiqueta(completarEan13('200001000125'), pesoDosDecimales).gramos, 1250);
});

test('checksum inválido', () => {
  const bien = completarEan13('210004201250');
  const mal = bien.slice(0, 12) + ((Number(bien[12]) + 1) % 10);
  const r = interpretarEtiqueta(mal, peso5);
  assert.equal(r.coincide, true);
  assert.equal(r.valido, false);
  assert.match(r.errores[0], /dígito verificador/);
  const sinValidar = interpretarEtiqueta(mal, { ...peso5, validar_digito: false });
  assert.equal(sinValidar.valido, true);
});

test('prefijo no reconocido y largo incorrecto', () => {
  const r = interpretarEtiqueta(completarEan13('779000100001'), peso5);
  assert.equal(r.coincide, false);
  assert.match(r.errores[0], /prefijo/);
  assert.equal(interpretarEtiqueta('20123', peso5).coincide, false);
  assert.equal(interpretarEtiqueta('20000010123AB', peso5).coincide, false);
  assert.equal(interpretarEtiqueta(null, peso5).coincide, false);
});

test('valor cero', () => {
  const r = interpretarEtiqueta(completarEan13('200004200000'), peso5);
  assert.equal(r.valido, false);
  assert.match(r.errores.join(), /peso cero/);
  const i = interpretarEtiqueta(completarEan13('200004200000'), importe5);
  assert.match(i.errores.join(), /importe cero/);
});

test('validación de formatos', () => {
  assert.deepEqual(validarFormato(peso5), []);
  assert.equal(validarFormato(null).length, 1);
  assert.ok(validarFormato({ ...peso5, longitud: 5 }).some((e) => /largo/.test(e)));
  assert.ok(validarFormato({ ...peso5, prefijos: [] }).some((e) => /prefijo/.test(e)));
  assert.ok(validarFormato({ ...peso5, prefijos: ['2', '21'] }).some((e) => /mismo largo/.test(e)));
  assert.ok(validarFormato({ ...peso5, prefijos: ['2x'] }).some((e) => /números/.test(e)));
  assert.ok(validarFormato({ ...peso5, plu: { inicio: 1, largo: 5 } }).some((e) => /prefijo/.test(e)));
  assert.ok(validarFormato({ ...peso5, valor: { inicio: 8, largo: 5 } }).some((e) => /se pasa/.test(e)));
  assert.ok(validarFormato({ ...peso5, valor: { inicio: 5, largo: 5 } }).some((e) => /superponerse/.test(e)));
  assert.ok(validarFormato({ ...peso5, plu: null }).some((e) => /PLU no es válida/.test(e)));
  assert.ok(validarFormato({ ...peso5, tipo_valor: 'otro' }).some((e) => /tipo de valor/.test(e)));
  assert.ok(validarFormato({ ...peso5, decimales: 9 }).some((e) => /decimales/.test(e)));
  const r = interpretarEtiqueta('2000001012345', { ...peso5, decimales: 9 });
  assert.equal(r.coincide, false);
});

test('presets: ninguno verificado y Creta vacío', () => {
  assert.ok(PRESETS_BALANZA.every((p) => p.verificado === false));
  assert.equal(obtenerPreset('creta').formato, null);
  assert.equal(obtenerPreset('no-existe'), null);
  for (const p of PRESETS_BALANZA.filter((x) => x.formato))
    assert.deepEqual(validarFormato(p.formato), [], p.id);
});

test('integración con la caja: peso, importe, PLU inexistente y código común', () => {
  const ctx = nuevoContexto();
  const s = ctx.servicios;
  const asado = crearProducto(ctx, { nombre: 'Asado', precio: 10000, plu: 42 });
  const carbon = crearProducto(ctx, {
    nombre: 'Carbón',
    unidad: 'unidad',
    precio: 5000,
    codigo_barras: '7790001000019',
  });

  const peso = s.ventas.resolverCodigo(completarEan13('210004201250'));
  assert.equal(peso.tipo, 'balanza');
  assert.equal(peso.item.producto_id, asado.id);
  assert.equal(peso.item.cantidad, 1250);
  assert.equal(peso.item.importe, 1250000);
  assert.match(peso.advertencias[0], /precio del sistema/);

  s.configuracion.guardar({
    balanza: { habilitada: true, preset: 'generico_importe_plu5', formato: importe5 },
  });
  const imp = s.ventas.resolverCodigo(completarEan13('200004215000'));
  assert.equal(imp.item.importe, 1500000);
  assert.equal(imp.item.importe_fijo, 1500000);
  assert.equal(imp.item.cantidad, 1500);

  assert.throws(() => s.ventas.resolverCodigo(completarEan13('200009915000')), /PLU 99/);
  const mal = completarEan13('200004215000');
  assert.throws(
    () => s.ventas.resolverCodigo(mal.slice(0, 12) + ((Number(mal[12]) + 1) % 10)),
    /dígito verificador/,
  );

  const comun = s.ventas.resolverCodigo('7790001000019');
  assert.equal(comun.tipo, 'producto');
  assert.equal(comun.item.producto_id, carbon.id);
  assert.equal(comun.item.cantidad, 1);
  assert.throws(() => s.ventas.resolverCodigo('123456'), /No hay ningún producto/);
  assert.throws(() => s.ventas.resolverCodigo('  '), /No se leyó/);

  // Balanza deshabilitada: se busca como código común
  s.configuracion.guardar({ balanza: { habilitada: false } });
  assert.throws(() => s.ventas.resolverCodigo(completarEan13('200004215000')), /No hay ningún producto/);

  // Pantalla "probar etiqueta"
  const prueba = s.balanza.probar(completarEan13('210004201250'), peso5);
  assert.equal(prueba.producto.id, asado.id);
  assert.equal(prueba.importe, 1250000);
  assert.ok(prueba.advertencias.some((a) => /deshabilitada/.test(a)));
  const pruebaImp = s.balanza.probar(completarEan13('200004215000'), importe5);
  assert.equal(pruebaImp.gramos, 1500);
  assert.equal(s.balanza.probar(completarEan13('200009915000'), peso5).producto, null);
  assert.equal(s.balanza.probar('7790001000019', peso5).codigo_comun.id, carbon.id);
  assert.equal(s.balanza.presets().length, PRESETS_BALANZA.length);
});
