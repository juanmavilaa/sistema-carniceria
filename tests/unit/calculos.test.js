import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analizarPagos,
  calcularTotales,
  gramosDesdeImporte,
  importeItem,
  montoDescuento,
  porcentajeEfectivo,
} from '../../src/compartido/calculos.js';

test('importe de ítems por kg y por unidad', () => {
  assert.equal(importeItem(1000000, 1250, 'kg'), 1250000); // $10.000/kg × 1,25 kg
  assert.equal(importeItem(1390000, 1234, 'kg'), 1715260);
  assert.equal(importeItem(999, 333, 'kg'), 333); // redondeo
  assert.equal(importeItem(550000, 3, 'unidad'), 1650000);
  assert.equal(gramosDesdeImporte(1250000, 1000000), 1250);
  assert.equal(gramosDesdeImporte(100, 0), 0);
});

test('descuentos por porcentaje y por monto', () => {
  assert.equal(montoDescuento(100000, { tipo: 'porcentaje', valor: 1000 }), 10000);
  assert.equal(montoDescuento(100001, { tipo: 'porcentaje', valor: 1050 }), 10500);
  assert.equal(montoDescuento(100000, { tipo: 'monto', valor: 2500 }), 2500);
  assert.equal(montoDescuento(100000, { tipo: 'monto', valor: 500000 }), 100000, 'no supera el subtotal');
  assert.equal(montoDescuento(100000, null), 0);
  assert.equal(montoDescuento(100000, { tipo: 'monto', valor: 0 }), 0);
  assert.equal(porcentajeEfectivo(100000, 10000), 1000);
  assert.equal(porcentajeEfectivo(0, 10), 0);
});

test('totales de una venta', () => {
  const items = [{ importe: 150000 }, { importe: 50000 }];
  assert.deepEqual(calcularTotales(items, null), { subtotal: 200000, descuento: 0, total: 200000 });
  assert.deepEqual(calcularTotales(items, { tipo: 'porcentaje', valor: 500 }), {
    subtotal: 200000,
    descuento: 10000,
    total: 190000,
  });
});

test('vuelto en efectivo', () => {
  const r = analizarPagos(15000, [{ medio_pago_id: 1, es_efectivo: true, monto: 20000 }]);
  assert.equal(r.valido, true);
  assert.equal(r.vuelto, 5000);
  assert.deepEqual(r.aplicados, [
    { medio_pago_id: 1, es_efectivo: true, monto: 15000, recibido: 20000, vuelto: 5000 },
  ]);
});

test('pagos mixtos exactos', () => {
  const r = analizarPagos(30000, [
    { medio_pago_id: 2, es_efectivo: false, monto: 20000 },
    { medio_pago_id: 1, es_efectivo: true, monto: 10000 },
  ]);
  assert.equal(r.valido, true);
  assert.equal(r.vuelto, 0);
  assert.equal(
    r.aplicados.reduce((s, p) => s + p.monto, 0),
    30000,
  );
});

test('pagos mixtos con vuelto del efectivo', () => {
  const r = analizarPagos(30000, [
    { medio_pago_id: 2, es_efectivo: false, monto: 20000 },
    { medio_pago_id: 1, es_efectivo: true, monto: 15000 },
  ]);
  assert.equal(r.vuelto, 5000);
  assert.equal(r.aplicados.find((p) => p.es_efectivo).monto, 10000);
  assert.equal(
    r.aplicados.reduce((s, p) => s + p.monto, 0),
    30000,
  );
});

test('pago incompleto y tarjeta que supera el total', () => {
  const falta = analizarPagos(30000, [{ medio_pago_id: 1, es_efectivo: true, monto: 10000 }]);
  assert.equal(falta.valido, false);
  assert.equal(falta.falta, 20000);
  assert.match(falta.error, /falta/i);
  const tarjeta = analizarPagos(30000, [{ medio_pago_id: 2, es_efectivo: false, monto: 35000 }]);
  assert.equal(tarjeta.valido, false);
  assert.match(tarjeta.error, /no pueden superar/);
  const vacio = analizarPagos(100, null);
  assert.equal(vacio.valido, false);
});

test('vuelto repartido entre varios pagos en efectivo', () => {
  const r = analizarPagos(10000, [
    { medio_pago_id: 1, es_efectivo: true, monto: 3000 },
    { medio_pago_id: 1, es_efectivo: true, monto: 10000 },
  ]);
  assert.equal(r.vuelto, 3000);
  assert.equal(
    r.aplicados.reduce((s, p) => s + p.monto, 0),
    10000,
  );
  assert.equal(r.aplicados.length, 1, 'el pago que queda en cero se descarta');
});
