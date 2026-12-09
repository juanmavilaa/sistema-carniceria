import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { limpiarTemporales, nuevaApp } from '../ayudantes/contexto.js';
import { completarEan13 } from '../../src/balanza/parser.js';

after(limpiarTemporales);

/** Siembra masiva directa en la base (2.000 productos y 50.000 ventas) para medir con volumen real. */
function sembrar(ctx) {
  const db = ctx.db;
  db.transaction(() => {
    const insP = db.prepare(
      `INSERT INTO productos (nombre, nombre_busqueda, codigo_barras, plu, unidad, precio, stock_actual, stock_minimo, activo, creado_en, actualizado_en)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, 1, '2026-01-01 00:00:00', '2026-01-01 00:00:00')`,
    );
    for (let i = 1; i <= 2000; i++) {
      const kg = i % 3 !== 0;
      insP.run(
        `Producto ${i}`,
        `producto ${i}`,
        kg ? null : `779${String(i).padStart(9, '0')}`,
        kg ? i : null,
        kg ? 'kg' : 'unidad',
        100000 + i * 10,
      );
    }
    db.prepare(
      "INSERT INTO cajas (abierta_en, fondo_inicial, estado, cerrada_en) VALUES ('2025-01-01 08:00:00', 0, 'cerrada', '2026-01-01 08:00:00')",
    ).run();
    const insV = db.prepare(
      "INSERT INTO ventas (caja_id, fecha, estado, subtotal, descuento_monto, total, estado_fiscal) VALUES (1, ?, 'completada', ?, 0, ?, 'no_facturada')",
    );
    const insI = db.prepare(
      "INSERT INTO venta_items (venta_id, producto_id, descripcion, unidad, cantidad, precio_unitario, importe, origen) VALUES (?, ?, 'x', 'kg', 1000, 100000, 100000, 'busqueda')",
    );
    const insPago = db.prepare(
      'INSERT INTO venta_pagos (venta_id, medio_pago_id, monto, vuelto) VALUES (?, 1, ?, 0)',
    );
    const inicio = new Date(2025, 9, 1).getTime();
    for (let i = 0; i < 50000; i++) {
      const fecha = new Date(inicio + i * 10 * 60 * 1000);
      const texto = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')} 10:00:00`;
      const id = insV.run(texto, 200000, 200000).lastInsertRowid;
      insI.run(id, (i % 2000) + 1);
      insI.run(id, ((i * 7) % 2000) + 1);
      insPago.run(id, 200000);
    }
  })();
}

test('rendimiento: agregar ítem y cobrar en menos de 150 ms con 2.000 productos y 50.000 ventas', async () => {
  const { ctx, pedir, autorizar } = await nuevaApp();
  sembrar(ctx);
  assert.equal(ctx.db.prepare('SELECT COUNT(*) FROM ventas').pluck().get(), 50000);
  await pedir('POST', '/api/caja/abrir', { fondo_inicial: 0 });

  const tiemposAgregar = [];
  const tiemposCobrar = [];
  for (let i = 0; i < 20; i++) {
    let t = performance.now();
    const etiqueta = await pedir(
      'GET',
      `/api/ventas/codigo/${completarEan13(`20${String(101 + i * 3).padStart(5, '0')}01250`)}`,
    );
    const comun = await pedir('GET', `/api/ventas/codigo/779${String(300 + i * 3).padStart(9, '0')}`);
    const busqueda = await pedir('GET', '/api/productos/buscar?q=producto%201');
    tiemposAgregar.push((performance.now() - t) / 3);
    assert.equal(etiqueta.estado, 200, JSON.stringify(etiqueta.json));
    assert.equal(comun.estado, 200, JSON.stringify(comun.json));
    assert.equal(busqueda.estado, 200);

    t = performance.now();
    const items = [etiqueta.json.item, comun.json.item];
    const total = items.reduce((a, x) => a + x.importe, 0);
    const venta = await pedir('POST', '/api/ventas', { items, pagos: [{ medio_pago_id: 1, monto: total }] });
    tiemposCobrar.push(performance.now() - t);
    assert.equal(venta.estado, 201, JSON.stringify(venta.json));
  }
  const p95 = (lista) => [...lista].sort((a, b) => a - b)[Math.floor(lista.length * 0.95) - 1];
  const agregar = p95(tiemposAgregar);
  const cobrar = p95(tiemposCobrar);
  console.log(`Agregar ítem p95: ${agregar.toFixed(1)} ms · Cobrar p95: ${cobrar.toFixed(1)} ms`);
  assert.ok(agregar < 150, `agregar ítem tardó ${agregar} ms`);
  assert.ok(cobrar < 150, `cobrar tardó ${cobrar} ms`);

  const t = performance.now();
  await autorizar();
  const balance = await pedir('GET', '/api/balance/semana?fecha=2026-02-10', null, { conToken: true });
  console.log(`Balance semanal con 50.000 ventas: ${(performance.now() - t).toFixed(1)} ms`);
  assert.equal(balance.estado, 200);
});
