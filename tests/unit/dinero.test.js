import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatearCantidad,
  formatearKg,
  formatearNumeroPesos,
  formatearPesos,
  formatearPorcentaje,
  parsearKg,
  parsearPesos,
  parsearPorcentaje,
  redondearPrecio,
} from '../../src/compartido/dinero.js';

test('formatea pesos en formato argentino', () => {
  assert.equal(formatearPesos(0), '$ 0,00');
  assert.equal(formatearPesos(5), '$ 0,05');
  assert.equal(formatearPesos(123456789), '$ 1.234.567,89');
  assert.equal(formatearPesos(-150050), '-$ 1.500,50');
  assert.equal(formatearNumeroPesos(100000), '1.000,00');
  assert.equal(formatearPesos(undefined), '$ 0,00');
});

test('interpreta importes escritos por personas', () => {
  assert.equal(parsearPesos('12.345,67'), 1234567);
  assert.equal(parsearPesos('12345,5'), 1234550);
  assert.equal(parsearPesos('12345.5'), 1234550);
  assert.equal(parsearPesos('12.345'), 1234500);
  assert.equal(parsearPesos('1.234.567'), 123456700);
  assert.equal(parsearPesos('$ 1.000'), 100000);
  assert.equal(parsearPesos('100'), 10000);
  assert.equal(parsearPesos('-50'), -5000);
  assert.equal(parsearPesos(12.5), 1250);
  assert.equal(parsearPesos(''), null);
  assert.equal(parsearPesos('abc'), null);
  assert.equal(parsearPesos('1,234'), null);
  assert.equal(parsearPesos(null), null);
  assert.equal(parsearPesos(Number.NaN), null);
});

test('formatea e interpreta kilos', () => {
  assert.equal(formatearKg(1250), '1,250 kg');
  assert.equal(formatearKg(50), '0,050 kg');
  assert.equal(formatearKg(-300), '-0,300 kg');
  assert.equal(formatearKg(1234567), '1.234,567 kg');
  assert.equal(parsearKg('1,25'), 1250);
  assert.equal(parsearKg('1.25'), 1250);
  assert.equal(parsearKg('0,5 kg'), 500);
  assert.equal(parsearKg('2'), 2000);
  assert.equal(parsearKg('-1,5'), -1500);
  assert.equal(parsearKg(1.5), 1500);
  assert.equal(parsearKg('1,2345'), null);
  assert.equal(parsearKg('x'), null);
  assert.equal(parsearKg(null), null);
  assert.equal(formatearCantidad(1500, 'kg'), '1,500 kg');
  assert.equal(formatearCantidad(3, 'unidad'), '3 u.');
  assert.equal(formatearCantidad(-1200, 'unidad'), '-1.200 u.');
});

test('porcentajes en puntos básicos', () => {
  assert.equal(parsearPorcentaje('7,5'), 750);
  assert.equal(parsearPorcentaje('10%'), 1000);
  assert.equal(parsearPorcentaje('-3'), -300);
  assert.equal(parsearPorcentaje(12.25), 1225);
  assert.equal(parsearPorcentaje('x'), null);
  assert.equal(parsearPorcentaje(null), null);
  assert.equal(formatearPorcentaje(750), '7,5 %');
  assert.equal(formatearPorcentaje(1000), '10 %');
  assert.equal(formatearPorcentaje(1225), '12,25 %');
});

test('redondeo de precios', () => {
  const r = (modo, multiplo) => ({ modo, multiplo });
  assert.equal(redondearPrecio(123456, r('ninguno', 1000)), 123456);
  assert.equal(redondearPrecio(123456, r('cercano', 1000)), 123000);
  assert.equal(redondearPrecio(123500, r('cercano', 1000)), 124000);
  assert.equal(redondearPrecio(123001, r('arriba', 1000)), 124000);
  assert.equal(redondearPrecio(123000, r('arriba', 1000)), 123000);
  assert.equal(redondearPrecio(123999, r('abajo', 1000)), 123000);
  assert.equal(redondearPrecio(1234567, r('cercano', 10000)), 1230000);
  assert.equal(redondearPrecio(150, r('cercano', 1)), 150);
  assert.equal(redondearPrecio(150, undefined), 150);
});
