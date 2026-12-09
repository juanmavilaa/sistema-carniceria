import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  crearProducto,
  limpiarTemporales,
  medio,
  nuevoContexto,
  CODIGO_ANULACION,
} from '../ayudantes/contexto.js';

after(limpiarTemporales);

function preparar() {
  const ctx = nuevoContexto();
  const asado = crearProducto(ctx, { nombre: 'Asado', precio: 10000, stock: 10000, plu: 1 });
  const carbon = crearProducto(ctx, {
    nombre: 'Carbón',
    unidad: 'unidad',
    precio: 5000,
    stock: 5,
    codigo_barras: '7790001000019',
  });
  return {
    ctx,
    s: ctx.servicios,
    asado,
    carbon,
    efectivo: medio(ctx, 'efectivo'),
    debito: medio(ctx, 'debito'),
    qr: medio(ctx, 'qr'),
  };
}

test('no se puede vender con la caja cerrada', async () => {
  const { s, asado, efectivo } = preparar();
  await assert.rejects(
    s.ventas.cobrar({
      items: [{ producto_id: asado.id, cantidad: 1000 }],
      pagos: [{ medio_pago_id: efectivo, monto: 1000000 }],
    }),
    (e) => e.codigo === 'CAJA_CERRADA',
  );
});

test('apertura, ventas con pagos mixtos, movimientos y cierre con arqueo', async () => {
  const { ctx, s, asado, carbon, efectivo, debito, qr } = preparar();
  assert.equal(s.caja.abierta(), null);
  const ap = s.caja.abrir({ fondo_inicial: 500000 });
  assert.equal(ap.caja.estado, 'abierta');
  assert.throws(() => s.caja.abrir({ fondo_inicial: 0 }), /Ya hay una caja abierta/);
  assert.throws(() => s.caja.abrir({ fondo_inicial: -1 }), /fondo/);

  // Venta 1: 1,5 kg de asado ($15.000) + 2 carbón ($10.000) = $25.000. Paga $10.000 débito + $20.000 efectivo → vuelto $5.000
  const v1 = await s.ventas.cobrar({
    items: [
      { producto_id: asado.id, cantidad: 1500, origen: 'busqueda' },
      { producto_id: carbon.id, cantidad: 2, origen: 'escaneo', codigo_leido: '7790001000019' },
    ],
    pagos: [
      { medio_pago_id: debito, monto: 1000000 },
      { medio_pago_id: efectivo, monto: 2000000 },
    ],
  });
  assert.equal(v1.venta.total, 2500000);
  assert.equal(v1.vuelto, 500000);
  assert.deepEqual(
    v1.venta.pagos.map((p) => [p.medio_pago_id, p.monto, p.recibido, p.vuelto]),
    [
      [debito, 1000000, 1000000, 0],
      [efectivo, 1500000, 2000000, 500000],
    ],
  );
  assert.equal(s.productos.obtener(asado.id).stock_actual, 8500);
  assert.equal(s.productos.obtener(carbon.id).stock_actual, 3);

  // Venta 2: genérico por QR con descuento chico (5 %)
  const v2 = await s.ventas.cobrar({
    items: [{ origen: 'generico', descripcion: 'Varios', importe: 200000 }],
    descuento: { tipo: 'porcentaje', valor: 500 },
    pagos: [{ medio_pago_id: qr, monto: 190000 }],
  });
  assert.equal(v2.venta.descuento_monto, 10000);
  assert.equal(v2.venta.items[0].producto_id, null);

  // Movimientos manuales
  s.caja.movimientoManual({ tipo: 'ingreso', monto: 100000, motivo: 'Cambio' });
  s.caja.movimientoManual({ tipo: 'retiro', monto: 300000, motivo: 'Retiro del dueño' });
  assert.throws(
    () => s.caja.movimientoManual({ tipo: 'otro', monto: 1, motivo: 'x' }),
    /ingreso o un retiro/,
  );
  assert.throws(() => s.caja.movimientoManual({ tipo: 'retiro', monto: 0, motivo: 'x' }), /mayor a cero/);
  assert.throws(() => s.caja.movimientoManual({ tipo: 'retiro', monto: 1, motivo: ' ' }), /motivo/);

  const res = s.caja.resumen(ap.caja.id);
  const esperado = Object.fromEntries(res.por_medio.map((m) => [m.medio_pago_id, m.esperado]));
  assert.equal(esperado[efectivo], 500000 + 1500000 + 100000 - 300000);
  assert.equal(esperado[debito], 1000000);
  assert.equal(esperado[qr], 190000);
  assert.equal(res.totales.ventas, 2690000);
  assert.equal(res.totales.cantidad_ventas, 2);
  assert.equal(res.totales.retiros, 300000);
  assert.equal(s.caja.verificarIntegridad(ap.caja.id).ok, true);

  // Cierre: faltan $500 en efectivo
  assert.throws(() => s.caja.cerrar({ contados: [{ medio_pago_id: efectivo, contado: -1 }] }), /negativos/);
  const cierre = s.caja.cerrar({
    contados: [
      { medio_pago_id: efectivo, contado: 1800000 - 50000 },
      { medio_pago_id: debito, contado: 1000000 },
      { medio_pago_id: qr, contado: 190000 },
    ],
    observaciones: 'Faltante chico',
  });
  assert.equal(cierre.caja.estado, 'cerrada');
  assert.equal(cierre.caja.diferencia_total, -50000);
  const arqEf = cierre.arqueo.find((a) => a.medio_pago_id === efectivo);
  assert.deepEqual([arqEf.esperado, arqEf.contado, arqEf.diferencia], [1800000, 1750000, -50000]);
  assert.ok(cierre.respaldo?.archivo, 'hace respaldo al cerrar');
  assert.equal(s.caja.verificarIntegridad(ap.caja.id).ok, true);
  assert.throws(
    () => s.caja.cerrar({ contados: [] }),
    (e) => e.codigo === 'CAJA_CERRADA',
  );
  assert.equal(s.caja.historial()[0].total_ventas, 2690000);
  assert.throws(() => s.caja.resumen(999), /No se encontró/);
  assert.equal(s.stock.verificarIntegridad().ok, true);
  void ctx;
});

test('validaciones de cobro', async () => {
  const { s, asado, carbon, efectivo, debito } = preparar();
  s.caja.abrir({ fondo_inicial: 0 });
  const item = { producto_id: asado.id, cantidad: 1000 };
  const casos = [
    [{ items: [], pagos: [] }, /no tiene productos/],
    [{ items: [item], pagos: [{ medio_pago_id: efectivo, monto: 500000 }] }, /falta cobrar/],
    [{ items: [item], pagos: [{ medio_pago_id: debito, monto: 2000000 }] }, /no pueden superar/],
    [{ items: [item], pagos: [{ medio_pago_id: 999, monto: 1000000 }] }, /No se encontró/],
    [{ items: [item], pagos: [{ medio_pago_id: efectivo, monto: 0 }] }, /mayores a cero/],
    [{ items: [{ producto_id: asado.id, cantidad: 0 }], pagos: [] }, /peso/],
    [{ items: [{ producto_id: carbon.id }], pagos: [] }, /cantidad/],
    [{ items: [{ producto_id: asado.id, cantidad: 2_000_000 }], pagos: [] }, /demasiado grande/],
    [{ items: [{ origen: 'generico', importe: 0 }], pagos: [] }, /importe/],
    [{ items: [null], pagos: [] }, /no es válido/],
    [{ items: [item], descuento: { tipo: 'x', valor: 1 }, pagos: [] }, /tipo de descuento/],
    [{ items: [item], descuento: { tipo: 'monto', valor: -1 }, pagos: [] }, /descuento no es válido/],
    [{ items: [item], descuento: { tipo: 'porcentaje', valor: 10001 }, pagos: [] }, /100 %/],
    [{ items: [item], descuento: { tipo: 'porcentaje', valor: 10000 }, pagos: [] }, /mayor a cero/],
  ];
  for (const [datos, patron] of casos)
    await assert.rejects(s.ventas.cobrar(datos, { autorizado: true }), patron, JSON.stringify(datos));
  s.productos.actualizar(carbon.id, { activo: false });
  await assert.rejects(
    s.ventas.cobrar({ items: [{ producto_id: carbon.id, cantidad: 1 }], pagos: [] }),
    /desactivado/,
  );
  assert.throws(() => s.ventas.resolverCodigo('7790001000019'), /desactivado/);
});

test('descuento grande requiere PIN', async () => {
  const { ctx, s, asado, efectivo } = preparar();
  s.caja.abrir({ fondo_inicial: 0 });
  // Límite por defecto: 10 % o $5.000
  const datos = (desc) => ({
    items: [{ producto_id: asado.id, cantidad: 1000 }],
    descuento: desc,
    pagos: [{ medio_pago_id: efectivo, monto: 1000000 }],
  });
  const calc = s.ventas.calcular(datos({ tipo: 'porcentaje', valor: 1500 }));
  assert.equal(calc.requiere_pin, true);
  assert.equal(s.ventas.calcular(datos({ tipo: 'porcentaje', valor: 1000 })).requiere_pin, false);
  await assert.rejects(
    s.ventas.cobrar(datos({ tipo: 'porcentaje', valor: 1500 })),
    (e) => e.codigo === 'PIN_REQUERIDO',
  );
  await assert.rejects(
    s.ventas.cobrar(datos({ tipo: 'monto', valor: 600000 })),
    (e) => e.codigo === 'PIN_REQUERIDO',
  );
  const ok = await s.ventas.cobrar(datos({ tipo: 'porcentaje', valor: 1500 }), { autorizado: true });
  assert.equal(ok.venta.total, 850000);
  assert.equal(ok.vuelto, 150000);
  assert.ok(ctx.servicios.auditoria.listar().some((a) => a.accion === 'descuento_autorizado'));
});

test('stock negativo permitido, sin aviso al cobrar (el comercio no usa stock)', async () => {
  const { s, carbon, efectivo } = preparar();
  s.caja.abrir({ fondo_inicial: 0 });
  const r = await s.ventas.cobrar({
    items: [{ producto_id: carbon.id, cantidad: 7 }],
    pagos: [{ medio_pago_id: efectivo, monto: 3500000 }],
  });
  assert.equal(s.productos.obtener(carbon.id).stock_actual, -2);
  assert.deepEqual(r.advertencias, []);
  assert.equal(s.stock.alertas().negativos, 1);
});

test('venta suspendida y retomada', async () => {
  const { s, asado, carbon, efectivo } = preparar();
  s.caja.abrir({ fondo_inicial: 0 });
  const items = [
    { producto_id: asado.id, cantidad: 2000, origen: 'busqueda' },
    { producto_id: carbon.id, cantidad: 1, origen: 'escaneo' },
  ];
  assert.throws(() => s.ventas.suspender({ items: [] }), /No hay productos/);
  const susp = s.ventas.suspender({ items, descripcion: 'Señora de rojo' });
  assert.equal(susp.total, 2500000);
  const lista = s.ventas.suspendidas();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].cantidad_items, 2);
  assert.equal(lista[0].descripcion, 'Señora de rojo');
  const datos = s.ventas.retomar(susp.id);
  assert.equal(datos.items.length, 2);
  assert.equal(s.ventas.suspendidas().length, 0);
  assert.throws(() => s.ventas.retomar(susp.id), /No se encontró/);
  const otra = s.ventas.suspender({ items });
  s.ventas.descartarSuspendida(otra.id);
  assert.throws(() => s.ventas.descartarSuspendida(otra.id), /No se encontró/);
  const tercera = s.ventas.suspender({ items });
  const v = await s.ventas.cobrar({
    items: datos.items,
    pagos: [{ medio_pago_id: efectivo, monto: 2500000 }],
    suspendida_id: tercera.id,
  });
  assert.equal(v.venta.total, 2500000);
  assert.equal(s.ventas.suspendidas().length, 0, 'al cobrar se borra la suspendida');
});

test('anulación con código de barras repone stock y revierte la caja', async () => {
  const { s, asado, efectivo, debito } = preparar();
  const caja = s.caja.abrir({ fondo_inicial: 100000 }).caja;
  const v = await s.ventas.cobrar({
    items: [{ producto_id: asado.id, cantidad: 1000 }],
    pagos: [
      { medio_pago_id: debito, monto: 400000 },
      { medio_pago_id: efectivo, monto: 600000 },
    ],
  });
  await assert.rejects(
    s.ventas.anular(v.venta_id, { motivo: 'error' }),
    (e) => e.codigo === 'CODIGO_ANULACION_INVALIDO',
  );
  await assert.rejects(
    s.ventas.anular(v.venta_id, { motivo: 'error', codigo: 'OTRO' }, { autorizado: true }),
    (e) => e.codigo === 'CODIGO_ANULACION_INVALIDO',
  );
  await assert.rejects(
    s.ventas.anular(v.venta_id, { motivo: ' ', codigo: CODIGO_ANULACION }, { autorizado: true }),
    /motivo/,
  );
  await assert.rejects(
    s.ventas.anular(999, { motivo: 'x', codigo: CODIGO_ANULACION }, { autorizado: true }),
    /No se encontró/,
  );
  const anulada = await s.ventas.anular(
    v.venta_id,
    { motivo: 'Cliente arrepentido', codigo: CODIGO_ANULACION },
    { autorizado: true },
  );
  assert.equal(anulada.estado, 'anulada');
  assert.equal(s.productos.obtener(asado.id).stock_actual, 10000);
  const res = s.caja.resumen(caja.id);
  assert.equal(res.por_medio.find((m) => m.medio_pago_id === efectivo).esperado, 100000);
  assert.equal(res.por_medio.find((m) => m.medio_pago_id === debito).esperado, 0);
  assert.equal(res.totales.ventas, 0);
  assert.equal(res.totales.anulaciones, 1000000);
  await assert.rejects(
    s.ventas.anular(v.venta_id, { motivo: 'x', codigo: CODIGO_ANULACION }, { autorizado: true }),
    /ya estaba anulada/,
  );
  const movs = s.stock.movimientos(asado.id).movimientos.map((m) => m.tipo);
  assert.deepEqual(movs.slice(0, 2), ['anulacion', 'venta']);
  assert.equal(s.caja.verificarIntegridad(caja.id).ok, true);
  assert.equal(s.ventas.listar({ estado: 'anulada' }).length, 1);
  assert.equal(s.ventas.listar({ fecha: '2026-10-07' }).length, 1);
  assert.equal(s.ventas.listar({ fecha: '2026-10-08' }).length, 0);

  // Anular con la caja cerrada no se puede
  const v2 = await s.ventas.cobrar({
    items: [{ producto_id: asado.id, cantidad: 1000 }],
    pagos: [{ medio_pago_id: efectivo, monto: 1000000 }],
  });
  s.caja.cerrar({ contados: [] });
  await assert.rejects(
    s.ventas.anular(v2.venta_id, { motivo: 'x', codigo: CODIGO_ANULACION }, { autorizado: true }),
    (e) => e.codigo === 'CAJA_CERRADA',
  );
});

test('balanza con importe fijo al cobrar', async () => {
  const { s, asado, efectivo } = preparar();
  s.caja.abrir({ fondo_inicial: 0 });
  const v = await s.ventas.cobrar({
    items: [
      {
        producto_id: asado.id,
        cantidad: 1,
        importe_fijo: 1234500,
        origen: 'balanza',
        codigo_leido: '2000001012345',
      },
    ],
    pagos: [{ medio_pago_id: efectivo, monto: 1234500 }],
  });
  assert.equal(v.venta.total, 1234500);
  assert.equal(v.venta.items[0].cantidad, 1235, 'peso calculado con el precio del sistema');
  assert.equal(v.venta.items[0].origen, 'balanza');
});

test('límites de importes: no se pierde precisión con valores absurdos', async () => {
  const { s, efectivo } = preparar();
  s.caja.abrir({ fondo_inicial: 0 });
  const caro = crearProducto(preparar().ctx, { nombre: 'x' }); // producto de otro contexto: solo para validar el alta
  assert.ok(caro.id);
  assert.throws(
    () => s.productos.crear({ nombre: 'Caro', unidad: 'unidad', precio: 2_000_000_000 }),
    /máximo/,
  );
  assert.throws(
    () => s.productos.crear({ nombre: 'Caro', unidad: 'unidad', precio: 100, costo: 2_000_000_000 }),
    /costo/,
  );
  const limite = s.productos.crear({
    nombre: 'Límite',
    unidad: 'unidad',
    precio: 1_000_000_000,
    stock_inicial: 5,
  });
  await assert.rejects(
    s.ventas.cobrar({
      items: [{ producto_id: limite.id, cantidad: 999_999 }],
      pagos: [{ medio_pago_id: efectivo, monto: 1 }],
    }),
    /demasiado grande/,
  );
  await assert.rejects(
    s.ventas.cobrar({
      items: [{ origen: 'generico', importe: 9_000_000_000_000_000 }],
      pagos: [{ medio_pago_id: efectivo, monto: 1 }],
    }),
    /no es válido/,
  );
  const descuentoEnorme = s.ventas.calcular({
    items: [{ origen: 'generico', importe: 1000 }],
    descuento: { tipo: 'monto', valor: 1e15 },
    pagos: [],
  });
  assert.equal(descuentoEnorme.totales.total, 0, 'el descuento nunca supera el subtotal');
});
