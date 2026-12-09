import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  crearProducto,
  crearReloj,
  limpiarTemporales,
  medio,
  nuevoContexto,
  CODIGO_ANULACION,
} from '../ayudantes/contexto.js';
import { diaSemana, esFechaValida, inicioSemana, sumarDias } from '../../src/lib/fechas.js';

after(limpiarTemporales);

test('fechas y semanas', () => {
  assert.equal(diaSemana('2026-10-07'), 3); // miércoles
  assert.equal(inicioSemana('2026-10-07', 1), '2026-10-05');
  assert.equal(inicioSemana('2026-10-07', 0), '2026-10-04');
  assert.equal(inicioSemana('2026-10-05', 1), '2026-10-05');
  assert.equal(inicioSemana('2026-10-04', 1), '2026-09-28');
  assert.equal(inicioSemana('2026-10-07', 4), '2026-10-01');
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(sumarDias('2026-03-01', -1), '2026-02-28');
  assert.equal(esFechaValida('2026-02-29'), false);
  assert.equal(esFechaValida('2028-02-29'), true);
  assert.equal(esFechaValida('hoy'), false);
});

test('balance semanal, por día y por rango, con comparación', async () => {
  // Semana anterior: lunes 28/9 → domingo 4/10. Semana actual: lunes 5/10 → domingo 11/10.
  const reloj = crearReloj(new Date(2026, 8, 29, 10, 0, 0));
  const ctx = nuevoContexto({ reloj });
  const s = ctx.servicios;
  const ef = medio(ctx, 'efectivo');
  const deb = medio(ctx, 'debito');
  const asado = crearProducto(ctx, { nombre: 'Asado', precio: 10000, costo: 7000, stock: 100000 });
  const carbon = crearProducto(ctx, { nombre: 'Carbón', unidad: 'unidad', precio: 5000, stock: 100 });
  const luz = s.categorias.listar('gasto').find((c) => c.nombre === 'Luz');
  const alquiler = s.categorias.listar('gasto').find((c) => c.nombre === 'Alquiler');
  const prov = s.proveedores.crear({ razon_social: 'Frigorífico' });

  // Semana anterior: una venta de $20.000
  s.caja.abrir({ fondo_inicial: 0 });
  await s.ventas.cobrar({
    items: [{ producto_id: asado.id, cantidad: 2000 }],
    pagos: [{ medio_pago_id: ef, monto: 2000000 }],
  });
  s.caja.cerrar({ contados: [] });

  // Semana actual, martes 6/10
  reloj.fijar(new Date(2026, 9, 6, 9, 0, 0));
  s.caja.abrir({ fondo_inicial: 0 });
  await s.ventas.cobrar({
    items: [{ producto_id: asado.id, cantidad: 1500 }],
    pagos: [{ medio_pago_id: ef, monto: 1500000 }],
  });
  await s.ventas.cobrar({
    items: [
      { producto_id: asado.id, cantidad: 1000 },
      { producto_id: carbon.id, cantidad: 2 },
    ],
    pagos: [
      { medio_pago_id: deb, monto: 1500000 },
      { medio_pago_id: ef, monto: 500000 },
    ],
  });
  const anulada = await s.ventas.cobrar({
    items: [{ producto_id: carbon.id, cantidad: 1 }],
    pagos: [{ medio_pago_id: ef, monto: 500000 }],
  });
  await s.ventas.anular(
    anulada.venta_id,
    { motivo: 'prueba', codigo: CODIGO_ANULACION },
    { autorizado: true },
  );
  s.proveedores.crearCompra({ proveedor_id: prov.id, total: 3000000 });
  s.proveedores.registrarPago({ proveedor_id: prov.id, monto: 1000000, medio_pago_id: deb });
  s.gastos.crear({ categoria_id: luz.id, monto: 400000, medio_pago_id: ef });
  s.gastos.crear({ categoria_id: alquiler.id, monto: 600000, medio_pago_id: deb });
  s.caja.cerrar({ contados: [] });

  // Miércoles 7/10
  reloj.fijar(new Date(2026, 9, 7, 9, 0, 0));
  s.caja.abrir({ fondo_inicial: 0 });
  await s.ventas.cobrar({
    items: [{ origen: 'generico', descripcion: 'Varios', importe: 300000 }],
    pagos: [{ medio_pago_id: ef, monto: 300000 }],
  });

  const sem = s.balance.semana('2026-10-07');
  assert.equal(sem.desde, '2026-10-05');
  assert.equal(sem.hasta, '2026-10-11');
  const t = sem.totales;
  assert.equal(t.ventas, 1500000 + 2000000 + 300000);
  assert.equal(t.cantidad_ventas, 3);
  assert.equal(t.compras, 3000000);
  assert.equal(t.pagos_proveedores, 1000000);
  assert.equal(t.gastos, 1000000);
  assert.equal(t.resultado_neto, 3800000 - 3000000 - 1000000);
  assert.equal(t.flujo_caja, 3800000 - 1000000 - 1000000);
  assert.equal(t.kg_vendidos, 2500);
  assert.equal(t.ticket_promedio, Math.round(3800000 / 3));
  assert.equal(sem.anuladas.cantidad, 1);
  const porMedio = Object.fromEntries(sem.por_medio.map((m) => [m.nombre, m.total]));
  assert.deepEqual(porMedio, { Efectivo: 1500000 + 500000 + 300000, Débito: 1500000 });
  assert.equal(
    sem.por_medio.reduce((a, m) => a + m.total, 0),
    t.ventas,
    'la suma por medio cuadra con el total',
  );
  assert.equal(sem.por_dia.length, 7);
  assert.equal(sem.por_dia.find((d) => d.dia === '2026-10-06').ventas, 3500000);
  assert.equal(sem.por_dia.find((d) => d.dia === '2026-10-06').gastos, 1000000);
  assert.equal(sem.ranking[0].nombre, 'Asado');
  assert.equal(sem.ranking[0].cantidad, 2500);
  assert.equal(sem.ranking[0].importe, 2500000);
  assert.equal(sem.gastos_por_categoria[0].nombre, 'Alquiler');
  assert.equal(sem.margen_estimado.costo, 1750000);
  assert.equal(sem.margen_estimado.ganancia_bruta, 2500000 - 1750000);

  assert.equal(sem.semana_anterior.totales.ventas, 2000000);
  assert.equal(sem.comparacion.ventas.anterior, 2000000);
  assert.equal(sem.comparacion.ventas.variacion, 9000, '+90 %');
  assert.equal(sem.comparacion.compras.variacion, null, 'sin base de comparación');

  const dia = s.balance.dia('2026-10-07');
  assert.equal(dia.totales.ventas, 300000);
  const rango = s.balance.rango('2026-09-28', '2026-10-07');
  assert.equal(rango.totales.ventas, 5800000);
  assert.equal(rango.por_dia.length, 10);

  // Con inicio de semana el domingo
  s.configuracion.guardar({ semana_inicio: 0 });
  assert.equal(s.balance.semana('2026-10-07').desde, '2026-10-04');

  assert.throws(() => s.balance.rango('2026-10-07', '2026-10-01'), /anterior/);
  assert.throws(() => s.balance.rango('x', '2026-10-01'), /no son válidas/);
  assert.throws(() => s.balance.rango('2024-01-01', '2026-10-01'), /400 días/);
  assert.throws(() => s.balance.semana('x'), /no es válida/);
});
