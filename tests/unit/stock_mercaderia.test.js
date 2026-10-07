import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { crearProducto, limpiarTemporales, nuevoContexto } from '../ayudantes/contexto.js';
import { costosPorValorDeVenta } from '../../src/servicios/mercaderia.js';

after(limpiarTemporales);

test('ajustes, mermas, alertas e historial de stock', () => {
  const ctx = nuevoContexto();
  const s = ctx.servicios;
  const asado = crearProducto(ctx, { nombre: 'Asado', stock: 10000, stock_minimo: 3000 });
  const carbon = crearProducto(ctx, { nombre: 'Carbón', unidad: 'unidad', stock: 2, stock_minimo: 5 });

  const aj = s.stock.ajustar(asado.id, { tipo: 'ajuste', stock_real: 9500, motivo: 'Conteo' });
  assert.equal(aj.stock_actual, 9500);
  const merma = s.stock.ajustar(asado.id, { tipo: 'merma', cantidad: 7000, motivo: 'Se echó a perder' });
  assert.equal(merma.stock_actual, 2500);
  assert.equal(
    s.stock.ajustar(carbon.id, { tipo: 'ajuste', cantidad: -3, motivo: 'Rotura' }).aviso_negativo,
    true,
  );

  assert.throws(
    () => s.stock.ajustar(asado.id, { tipo: 'ajuste', stock_real: 2500, motivo: 'x' }),
    /no hay nada/,
  );
  assert.throws(() => s.stock.ajustar(asado.id, { tipo: 'ajuste', motivo: 'x' }), /stock real/);
  assert.throws(() => s.stock.ajustar(asado.id, { tipo: 'merma', cantidad: -1, motivo: 'x' }), /perdió/);
  assert.throws(
    () => s.stock.ajustar(asado.id, { tipo: 'robo', cantidad: 1, motivo: 'x' }),
    /tipo de ajuste/,
  );
  assert.throws(() => s.stock.ajustar(asado.id, { tipo: 'merma', cantidad: 1, motivo: '' }), /motivo/);
  assert.throws(() => s.stock.ajustar(999, { tipo: 'merma', cantidad: 1, motivo: 'x' }), /No se encontró/);
  assert.throws(() => s.stock.aplicarMovimiento(asado.id, 'otro', 1), /inválido/);
  assert.throws(() => s.stock.aplicarMovimiento(asado.id, 'ingreso', 0), /cantidad/);
  assert.throws(() => s.stock.aplicarMovimiento(999, 'ingreso', 1), /No se encontró/);

  const hist = s.stock.movimientos(asado.id).movimientos;
  assert.deepEqual(
    hist.map((m) => [m.tipo, m.cantidad, m.stock_resultante]),
    [
      ['merma', -7000, 2500],
      ['ajuste', -500, 9500],
      ['ingreso', 10000, 10000],
    ],
  );
  assert.throws(() => s.stock.movimientos(999), /No se encontró/);
  const alertas = s.stock.alertas();
  assert.equal(alertas.cantidad, 2);
  assert.equal(alertas.negativos, 1);
  assert.equal(s.stock.listado({ texto: 'asado' })[0].bajo, true);
  assert.ok(s.auditoria.listar().some((a) => a.accion === 'stock_merma'));
  assert.equal(s.stock.verificarIntegridad().ok, true);
});

function contextoConPlantilla() {
  const ctx = nuevoContexto();
  const s = ctx.servicios;
  const asado = crearProducto(ctx, { nombre: 'Asado', precio: 10000 });
  const vacio = crearProducto(ctx, { nombre: 'Vacío', precio: 12000 });
  const picada = crearProducto(ctx, { nombre: 'Picada', precio: 8000 });
  const carbon = crearProducto(ctx, { nombre: 'Carbón', unidad: 'unidad', precio: 5000 });
  const plantilla = s.mercaderia.crearPlantilla({
    nombre: 'Media res',
    merma: 1000,
    cortes: [
      { producto_id: asado.id, porcentaje: 3333 },
      { producto_id: vacio.id, porcentaje: 1667 },
      { producto_id: picada.id, porcentaje: 4000 },
    ],
  });
  return { ctx, s, asado, vacio, picada, carbon, plantilla };
}

test('plantillas de desposte: validaciones y edición', () => {
  const { s, asado, vacio, carbon, plantilla } = contextoConPlantilla();
  assert.equal(plantilla.cortes.length, 3);
  const base = { nombre: 'Otra', merma: 1000, cortes: [{ producto_id: asado.id, porcentaje: 9000 }] };
  assert.throws(() => s.mercaderia.crearPlantilla({ ...base, nombre: 'Media res' }), /Ya existe/);
  assert.throws(() => s.mercaderia.crearPlantilla({ ...base, nombre: '' }), /nombre/);
  assert.throws(() => s.mercaderia.crearPlantilla({ ...base, merma: 10000 }), /merma/);
  assert.throws(() => s.mercaderia.crearPlantilla({ ...base, cortes: [] }), /al menos un corte/);
  assert.throws(
    () => s.mercaderia.crearPlantilla({ ...base, cortes: [{ producto_id: carbon.id, porcentaje: 9000 }] }),
    /por kg/,
  );
  assert.throws(
    () =>
      s.mercaderia.crearPlantilla({
        ...base,
        cortes: [
          { producto_id: asado.id, porcentaje: 4500 },
          { producto_id: asado.id, porcentaje: 4500 },
        ],
      }),
    /repetido/,
  );
  assert.throws(
    () => s.mercaderia.crearPlantilla({ ...base, cortes: [{ producto_id: asado.id, porcentaje: 0 }] }),
    /porcentaje/,
  );
  assert.throws(
    () => s.mercaderia.crearPlantilla({ ...base, cortes: [{ producto_id: asado.id, porcentaje: 8000 }] }),
    /sumar 100 %.*90/,
  );
  const editada = s.mercaderia.actualizarPlantilla(plantilla.id, {
    merma: 500,
    cortes: [
      { producto_id: asado.id, porcentaje: 5000 },
      { producto_id: vacio.id, porcentaje: 4500 },
    ],
  });
  assert.equal(editada.cortes.length, 2);
  assert.equal(editada.merma, 500);
  const otra = s.mercaderia.crearPlantilla(base);
  assert.throws(() => s.mercaderia.actualizarPlantilla(otra.id, { nombre: 'Media res' }), /Ya existe/);
  assert.equal(s.mercaderia.actualizarPlantilla(otra.id, { activo: false }).activo, 0);
  assert.equal(s.mercaderia.listarPlantillas({ soloActivas: true }).length, 1);
  assert.throws(() => s.mercaderia.obtenerPlantilla(999), /No se encontró/);
});

test('desposte: reparto, ajuste manual, merma y costo', () => {
  const { ctx, s, asado, vacio, picada, plantilla } = contextoConPlantilla();
  const calc = s.mercaderia.calcularDesposte({
    plantilla_id: plantilla.id,
    peso_total: 100001,
    costo_total: 90000000,
  });
  assert.deepEqual(
    calc.cortes.map((c) => c.cantidad),
    [33330, 16670, 40000],
  );
  assert.equal(calc.aprovechable, 90000);
  assert.equal(calc.merma, 10001, 'el resto del redondeo va a la merma');
  assert.equal(calc.costo_kg, 1000000, '$900.000 / 90 kg = $10.000/kg en promedio');
  assert.ok(
    calc.cortes[1].costo_unitario > calc.cortes[0].costo_unitario,
    'el vacío (más caro) absorbe más costo',
  );
  assert.equal(calc.aprovechable + calc.merma, 100001);
  assert.throws(
    () => s.mercaderia.calcularDesposte({ plantilla_id: plantilla.id, peso_total: 0 }),
    /peso total/,
  );

  const prov = s.proveedores.crear({ razon_social: 'Frigorífico' });
  const ingreso = s.mercaderia.ingresoDesposte({
    plantilla_id: plantilla.id,
    peso_total: 100000,
    costo_total: 90000000,
    proveedor_id: prov.id,
    cortes: [
      { producto_id: asado.id, cantidad: 34000 },
      { producto_id: vacio.id, cantidad: 16000 },
      { producto_id: picada.id, cantidad: 40000 },
    ],
    compra: { numero_comprobante: 'A-0001-123' },
  });
  assert.equal(ingreso.tipo, 'desposte');
  assert.equal(ingreso.merma, 10000);
  assert.equal(ingreso.items.length, 3);
  assert.equal(s.productos.obtener(asado.id).stock_actual, 34000);
  // Costo repartido por valor de venta: todos los cortes con el mismo margen y el total se conserva.
  const costos = ingreso.items.map((it) => ({ ...it, precio: s.productos.obtener(it.producto_id).precio }));
  const totalCosto = costos.reduce((a, it) => a + (it.costo_unitario * it.cantidad) / 1000, 0);
  assert.ok(Math.abs(totalCosto - 90000000) < 100, `costo total repartido: ${totalCosto}`);
  const margenes = costos.map((it) => Math.round((it.precio * 1000) / it.costo_unitario));
  assert.ok(Math.max(...margenes) - Math.min(...margenes) <= 1, `márgenes iguales: ${margenes}`);
  assert.equal(s.productos.obtener(asado.id).costo, 1056338);
  assert.ok(s.productos.obtener(vacio.id).costo > s.productos.obtener(picada.id).costo);
  const compra = s.proveedores.listarCompras({ proveedor_id: prov.id })[0];
  assert.equal(compra.total, 90000000);
  assert.equal(compra.ingreso_id, ingreso.id);
  assert.equal(s.proveedores.obtener(prov.id).saldo, 90000000);
  assert.equal(s.mercaderia.listarIngresos()[0].compra_id, compra.id);

  const sinCortes = s.mercaderia.ingresoDesposte({ plantilla_id: plantilla.id, peso_total: 10000 });
  assert.equal(sinCortes.items.reduce((a, i) => a + i.cantidad, 0) + sinCortes.merma, 10000);

  assert.throws(
    () => s.mercaderia.ingresoDesposte({ plantilla_id: plantilla.id, peso_total: 0 }),
    /peso total/,
  );
  assert.throws(
    () =>
      s.mercaderia.ingresoDesposte({
        plantilla_id: plantilla.id,
        peso_total: 1000,
        cortes: [{ producto_id: asado.id, cantidad: 2000 }],
      }),
    /más que el peso total/,
  );
  assert.throws(
    () =>
      s.mercaderia.ingresoDesposte({
        plantilla_id: plantilla.id,
        peso_total: 1000,
        cortes: [{ producto_id: asado.id, cantidad: 0 }],
      }),
    /al menos un corte/,
  );
  assert.throws(
    () =>
      s.mercaderia.ingresoDesposte({
        plantilla_id: plantilla.id,
        peso_total: 1000,
        cortes: [{ producto_id: asado.id, cantidad: -1 }],
      }),
    /negativos/,
  );
  assert.throws(
    () => s.mercaderia.ingresoDesposte({ plantilla_id: plantilla.id, peso_total: 1000, cortes: [] }),
    /No hay cortes/,
  );
  assert.throws(
    () => s.mercaderia.ingresoDesposte({ plantilla_id: plantilla.id, peso_total: 1000, costo_total: -1 }),
    /costo/,
  );
  assert.throws(
    () =>
      s.mercaderia.ingresoDesposte({
        plantilla_id: plantilla.id,
        peso_total: 1000,
        compra: { numero_comprobante: '1' },
        costo_total: 100,
      }),
    /proveedor/,
  );
  assert.equal(s.stock.verificarIntegridad().ok, true);
  void ctx;
});

test('ingreso directo de mercadería', () => {
  const { ctx, s, asado, carbon } = contextoConPlantilla();
  const prov = s.proveedores.crear({ razon_social: 'Distribuidora' });
  const ing = s.mercaderia.ingresoDirecto({
    proveedor_id: prov.id,
    items: [
      { producto_id: asado.id, cantidad: 12500, costo_unitario: 800000 },
      { producto_id: carbon.id, cantidad: 10, costo_unitario: 300000 },
    ],
    compra: { numero_comprobante: 'B-1' },
    notas: 'Entrega del martes',
  });
  assert.equal(ing.costo_total, 10000000 + 3000000);
  assert.equal(s.productos.obtener(carbon.id).stock_actual, 10);
  assert.equal(s.productos.obtener(carbon.id).costo, 300000);
  assert.equal(s.proveedores.obtener(prov.id).saldo, 13000000);
  const sinCosto = s.mercaderia.ingresoDirecto({
    items: [{ producto_id: asado.id, cantidad: 1000 }],
    fecha: '2026-10-01',
  });
  assert.equal(sinCosto.costo_total, null);
  assert.equal(sinCosto.fecha, '2026-10-01 12:00:00');
  assert.throws(() => s.mercaderia.ingresoDirecto({ items: [] }), /al menos un producto/);
  assert.throws(
    () => s.mercaderia.ingresoDirecto({ items: [{ producto_id: asado.id, cantidad: 0 }] }),
    /cantidad/,
  );
  assert.throws(
    () =>
      s.mercaderia.ingresoDirecto({ items: [{ producto_id: asado.id, cantidad: 1, costo_unitario: -1 }] }),
    /costo/,
  );
  assert.throws(
    () => s.mercaderia.ingresoDirecto({ items: [{ producto_id: asado.id, cantidad: 1 }], proveedor_id: 999 }),
    /No se encontró/,
  );
  assert.throws(
    () =>
      s.mercaderia.ingresoDirecto({ items: [{ producto_id: asado.id, cantidad: 1 }], fecha: '2030-01-01' }),
    /futura/,
  );
  assert.throws(
    () =>
      s.mercaderia.ingresoDirecto({ items: [{ producto_id: asado.id, cantidad: 1 }], fecha: '2026-02-30' }),
    /no es válida/,
  );
  assert.throws(
    () =>
      s.mercaderia.ingresoDirecto({
        items: [{ producto_id: asado.id, cantidad: 1 }],
        proveedor_id: prov.id,
        compra: {},
      }),
    /total de la compra/,
  );
  assert.throws(() => s.mercaderia.obtenerIngreso(999), /No se encontró/);
  assert.equal(s.mercaderia.listarIngresos({ desde: '2026-10-01', hasta: '2026-10-07' }).length, 2);
  assert.equal(s.stock.verificarIntegridad().ok, true);
  void ctx;
});

test('reparto de costo por valor de venta: casos límite', () => {
  const cortes = [
    { producto_id: 1, cantidad: 30000 },
    { producto_id: 2, cantidad: 10000 },
    { producto_id: 3, cantidad: 0 },
  ];
  assert.equal(costosPorValorDeVenta(cortes, null, () => 1).size, 0, 'sin costo no hay reparto');
  const sinPrecios = costosPorValorDeVenta(cortes, 4000000, () => 0);
  assert.equal(sinPrecios.get(1), 100000, 'sin precios: costo por kg parejo');
  assert.equal(sinPrecios.get(2), 100000);
  assert.equal(sinPrecios.has(3), false, 'los cortes sin kilos no reciben costo');
  const conPrecios = costosPorValorDeVenta(cortes, 4000000, (id) => (id === 1 ? 200000 : 400000));
  assert.equal(conPrecios.get(2), conPrecios.get(1) * 2);
});
