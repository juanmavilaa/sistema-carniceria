import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearEntorno, receptorA, CUIT_CLIENTE_MONO } from '../ayudas/entorno.js';

const CODIGO_ANULACION = '7798162838854';
const ACTIVAR = 'ACTIVAR RESPONSABLE INSCRIPTO';
const comprobantes = (e, ventaId) => e.s.ventas.obtener(ventaId).comprobantes;
const factura = (e, ventaId) =>
  comprobantes(e, ventaId).find((c) => c.clase === 'factura' && c.estado === 'autorizado');

async function entornoRI() {
  const e = crearEntorno({ condicion: 'monotributo' });
  e.bondiola = e.producto({ nombre: 'BONDIOLA', precio: 1_000_000 });
  e.carbon = e.producto({ nombre: 'CARBON', unidad: 'unidad', precio: 500_000 });
  await e.s.facturacion.activarRI({ confirmacion: ACTIVAR });
  return e;
}
const pago = (e, monto) => [{ medio_pago_id: e.postnet.id, monto }];

test('MONOTRIBUTO: sigue emitiendo Factura C con el PV de siempre, aunque el cliente sea inscripto', async () => {
  const e = crearEntorno({ condicion: 'monotributo' });
  const p = e.producto({ nombre: 'BONDIOLA' });
  const v = await e.vender({
    items: [{ producto_id: p.id, cantidad: 1250 }],
    pagos: pago(e, 1_250_000),
    receptor: receptorA(),
  });
  const f = factura(e, v.venta_id);
  assert.equal(f.letra, 'C');
  assert.equal(f.tipo_comprobante, 11);
  assert.equal(f.punto_venta, 2);
  assert.equal(f.importe_iva, 0);
  const pedido = e.arca.estado.solicitudes.at(-1);
  assert.equal(pedido.tipo, 11);
  assert.equal(pedido.ivaItems.length, 0, 'la C no discrimina IVA');
  assert.equal(
    pedido.condicionId,
    1,
    'CondicionIVAReceptorId presente y válido para la clase C (cliente inscripto = 1)',
  );
  e.cerrar();
});

test('MONOTRIBUTO: consumidor final lleva CondicionIVAReceptorId 5 y la venta en efectivo no se factura', async () => {
  const e = crearEntorno();
  const p = e.producto({ nombre: 'BONDIOLA' });
  const v = await e.vender({ items: [{ producto_id: p.id, cantidad: 1000 }], pagos: pago(e, 1_000_000) });
  assert.equal(e.arca.estado.solicitudes.at(-1).condicionId, 5);
  const efectivo = await e.vender({
    items: [{ producto_id: p.id, cantidad: 1000 }],
    pagos: [{ medio_pago_id: e.efectivo.id, monto: 1_000_000 }],
  });
  assert.equal(efectivo.venta.estado_fiscal, 'no_facturada');
  assert.ok(v.venta.estado_fiscal === 'facturada');
  e.cerrar();
});

test('ACTIVACIÓN: se bloquea con datos incompletos y no cambia nada', async () => {
  const e = crearEntorno();
  e.s.configuracion.guardar({ facturacion: { domicilio: '', punto_venta_ri: null } });
  const v = await e.s.facturacion.verificarActivacion();
  assert.equal(v.listo, false);
  await assert.rejects(
    () => e.s.facturacion.activarRI({ confirmacion: ACTIVAR }),
    (err) => err.codigo === 'ACTIVACION_BLOQUEADA',
  );
  assert.equal(e.s.configuracion.obtener('facturacion').condicion_fiscal, 'monotributo');
  e.cerrar();
});

test('ACTIVACIÓN: exige la confirmación escrita, hace backup y registra quién y cuándo', async () => {
  const e = crearEntorno();
  await assert.rejects(() => e.s.facturacion.activarRI({ confirmacion: 'sí' }), /confirmación/);
  const antes = e.s.facturacion;
  const v = await antes.verificarActivacion();
  assert.ok(v.listo, JSON.stringify(v.items.filter((i) => !i.ok)));
  assert.ok(v.items.find((i) => i.clave === 'pv').ok, 'el PV 3 está habilitado para 1, 6, 3 y 8');
  const r = await e.s.facturacion.activarRI({ confirmacion: ACTIVAR, usuario: 'PC-CAJA' });
  assert.ok(r.ok && r.respaldo, 'se hizo un backup automático');
  const c = e.s.configuracion.obtener('facturacion');
  assert.equal(c.condicion_fiscal, 'responsable_inscripto');
  assert.equal(c.ri_activado_por, 'PC-CAJA');
  assert.ok(c.ri_activado_en);
  assert.ok(e.s.auditoria.listar({ limite: 20 }).some((a) => a.accion === 'facturacion_modo_ri_activado'));
  await assert.rejects(() => e.s.facturacion.activarRI({ confirmacion: ACTIVAR }), /ya está/);
  e.cerrar();
});

test('ACTIVACIÓN: con un punto de venta que ARCA no tiene, no se activa', async () => {
  const e = crearEntorno({ puntosVenta: [2] }); // el PV 3 no existe
  const v = await e.s.facturacion.verificarActivacion();
  assert.equal(v.listo, false);
  assert.match(v.items.find((i) => i.clave === 'pv').detalle, /punto de venta/i);
  e.cerrar();
});

test('RI: consumidor final -> Factura B (PV nuevo, DocTipo 99, Iva en el pedido)', async () => {
  const e = await entornoRI();
  const v = await e.vender({
    items: [
      { producto_id: e.bondiola.id, cantidad: 1250 },
      { producto_id: e.carbon.id, cantidad: 2 },
    ],
    pagos: pago(e, 2_250_000),
  });
  const f = factura(e, v.venta_id);
  assert.equal(f.letra, 'B');
  assert.equal(f.tipo_comprobante, 6);
  assert.equal(f.punto_venta, 3);
  assert.equal(f.importe_total, 2_250_000);
  assert.equal(f.importe_neto + f.importe_iva, 2_250_000);
  const pedido = e.arca.estado.solicitudes.at(-1);
  assert.equal(pedido.docTipo, 99);
  assert.equal(pedido.docNro, '0');
  assert.equal(pedido.condicionId, 5);
  assert.equal(pedido.ivaItems.length, 1, 'todo con el mismo IVA por defecto (10,5 %)');
  assert.equal(pedido.ivaItems[0].id, 4);
  assert.equal(pedido.total, pedido.noGrav + pedido.neto + pedido.exento + pedido.iva);
  e.cerrar();
});

test('RI: el efectivo NO se factura, Postnet SÍ, y en un pago mixto solo la parte de Postnet', async () => {
  const e = await entornoRI();
  const item = [{ producto_id: e.bondiola.id, cantidad: 1000 }]; // $ 10.000
  const efectivo = await e.vender({
    items: item,
    pagos: [{ medio_pago_id: e.efectivo.id, monto: 1_000_000 }],
  });
  assert.equal(efectivo.venta.estado_fiscal, 'no_facturada');
  assert.equal(comprobantes(e, efectivo.venta_id).length, 0);
  assert.equal(e.arca.estado.solicitudes.length, 0, 'ARCA no recibió nada');
  const postnet = await e.vender({ items: item, pagos: pago(e, 1_000_000) });
  assert.equal(postnet.venta.estado_fiscal, 'facturada');
  assert.equal(factura(e, postnet.venta_id).importe_total, 1_000_000);
  const mixto = await e.vender({
    items: item,
    pagos: [
      { medio_pago_id: e.efectivo.id, monto: 400_000 },
      { medio_pago_id: e.postnet.id, monto: 600_000 },
    ],
  });
  assert.equal(factura(e, mixto.venta_id).importe_total, 600_000, 'se factura solo lo pagado con Postnet');
  // Si después se pasa el efectivo a Postnet, se factura.
  const cambio = await e.s.ventas.cambiarMedioPago(efectivo.venta_id, { medio_pago_id: e.postnet.id });
  assert.equal(cambio.venta.estado_fiscal, 'facturada');
  e.cerrar();
});

test('RI: productos con distinto IVA -> dos alícuotas en el array Iva y el total cobrado no cambia', async () => {
  const e = await entornoRI();
  e.s.productos.confirmarIvaCategoria(null, 5); // todo lo sin categoría pasa a 21 % confirmado
  const hueso = e.producto({
    nombre: 'HUESO',
    unidad: 'unidad',
    precio: 200_000,
    alicuota_iva: 4,
    iva_confirmado: true,
  });
  const v = await e.vender({
    items: [
      { producto_id: e.carbon.id, cantidad: 1 },
      { producto_id: hueso.id, cantidad: 1 },
    ],
    pagos: pago(e, 700_000),
  });
  const pedido = e.arca.estado.solicitudes.at(-1);
  assert.deepEqual(pedido.ivaItems.map((a) => a.id).sort(), [4, 5]);
  assert.equal(factura(e, v.venta_id).importe_total, 700_000);
  e.cerrar();
});

test('RI: cliente con CUIT inscripto -> Factura A; monotributista -> Factura A con su condición', async () => {
  const e = await entornoRI();
  const a = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
    receptor: receptorA(),
  });
  const fa = factura(e, a.venta_id);
  assert.equal(fa.letra, 'A');
  assert.equal(fa.tipo_comprobante, 1);
  assert.equal(e.arca.estado.solicitudes.at(-1).condicionId, 1);
  assert.equal(e.arca.estado.solicitudes.at(-1).docTipo, 80);
  const m = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
    receptor: receptorA('monotributo', CUIT_CLIENTE_MONO),
  });
  assert.equal(factura(e, m.venta_id).letra, 'A');
  assert.equal(e.arca.estado.solicitudes.at(-1).condicionId, 6);
  // El cliente quedó guardado para la próxima vez.
  assert.ok(e.s.clientes.porCuit('30500010912'));
  e.cerrar();
});

test('RI: Factura A con CUIT inválido o sin CUIT no se emite', async () => {
  const e = await entornoRI();
  const v = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
    receptor: { ...receptorA(), nro_doc: '30500010913' },
  });
  assert.ok(v.advertencias.join(' ').match(/CUIT/));
  assert.equal(comprobantes(e, v.venta_id).length, 0);
  assert.equal(e.arca.estado.solicitudes.length, 0);
  e.cerrar();
});

test('RI: consumidor final desde $ 10.000.000 sin identificar se bloquea; con DNI o CUIT se factura', async () => {
  const e = await entornoRI();
  const caro = e.producto({ nombre: 'CAMION DE CARNE', unidad: 'unidad', precio: 1_000_000_000 });
  const sin = await e.vender({
    items: [{ producto_id: caro.id, cantidad: 1 }],
    pagos: pago(e, 1_000_000_000),
  });
  assert.match(sin.advertencias.join(' '), /identificar/i);
  assert.equal(comprobantes(e, sin.venta_id).length, 0);
  const con = await e.s.facturacion.facturarVenta(sin.venta_id, { tipo_doc: 'DNI', nro_doc: '12345678' });
  assert.ok(con.ok);
  assert.equal(factura(e, sin.venta_id).letra, 'B');
  e.cerrar();
});

test('RI: anular una venta facturada emite la nota de crédito total (A y B) asociada a la factura', async () => {
  const e = await entornoRI();
  const b = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
  });
  const a = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
    receptor: receptorA(),
  });
  for (const [v, tipoNota, tipoFactura] of [
    [b, 8, 6],
    [a, 3, 1],
  ]) {
    await e.s.ventas.anular(v.venta_id, { motivo: 'prueba', codigo: CODIGO_ANULACION });
    const nota = comprobantes(e, v.venta_id).find((c) => c.clase === 'nota_credito');
    assert.equal(nota.tipo_comprobante, tipoNota);
    assert.equal(nota.importe_total, 1_000_000);
    const pedido = e.arca.estado.solicitudes.at(-1);
    assert.equal(pedido.tipo, tipoNota);
    assert.equal(pedido.asociado.tipo, tipoFactura);
    assert.equal(pedido.asociado.pv, 3);
    assert.equal(pedido.asociado.numero, factura(e, v.venta_id).numero);
  }
  e.cerrar();
});

test('RI: nota de crédito parcial por ítems, luego el resto, y no se acredita dos veces', async () => {
  const e = await entornoRI();
  const v = await e.vender({
    items: [
      { producto_id: e.bondiola.id, cantidad: 1000 },
      { producto_id: e.carbon.id, cantidad: 2 },
    ],
    pagos: pago(e, 2_000_000),
  });
  const { items } = e.s.facturacion.itemsAcreditables(v.venta_id);
  assert.equal(items.length, 2);
  await e.s.facturacion.emitirNotaCredito(v.venta_id, { items: [1] }); // el carbón
  const n1 = comprobantes(e, v.venta_id).filter((c) => c.clase === 'nota_credito');
  assert.equal(n1.length, 1);
  assert.equal(n1[0].importe_total, 1_000_000);
  await assert.rejects(
    () => e.s.facturacion.emitirNotaCredito(v.venta_id, { items: [1] }),
    /ya tiene nota de crédito/,
  );
  await e.s.facturacion.emitirNotaCredito(v.venta_id); // el resto
  const notas = comprobantes(e, v.venta_id).filter((c) => c.clase === 'nota_credito');
  assert.equal(notas.length, 2);
  assert.equal(
    notas.reduce((s, n) => s + n.importe_total, 0),
    2_000_000,
    'entre las dos acreditan exactamente la factura',
  );
  assert.equal(await e.s.facturacion.emitirNotaCredito(v.venta_id), null, 'ya no queda nada para acreditar');
  e.cerrar();
});

test('RI: una Factura C vieja no admite nota de crédito desde el sistema (lo decide la contadora)', async () => {
  const e = crearEntorno({ condicion: 'monotributo' });
  const p = e.producto({ nombre: 'BONDIOLA' });
  const v = await e.vender({ items: [{ producto_id: p.id, cantidad: 1000 }], pagos: pago(e, 1_000_000) });
  assert.equal(factura(e, v.venta_id).letra, 'C');
  await e.s.facturacion.activarRI({ confirmacion: ACTIVAR });
  await assert.rejects(
    () => e.s.facturacion.emitirNotaCredito(v.venta_id),
    (err) => err.codigo === 'NC_C_BLOQUEADA',
  );
  await assert.rejects(
    () => e.s.ventas.anular(v.venta_id, { motivo: 'x', codigo: CODIGO_ANULACION }),
    /Monotributista/,
  );
  assert.equal(e.s.ventas.obtener(v.venta_id).estado, 'completada', 'la venta NO se anuló');
  // La C histórica sigue visible y consultable.
  assert.equal(factura(e, v.venta_id).letra, 'C');
  e.cerrar();
});

test('ARCA rechaza: la venta queda pendiente de facturar y se reintenta sin duplicar', async () => {
  const e = await entornoRI();
  e.arca.estado.rechazar = { codigo: 10015, mensaje: 'Rechazo de prueba' };
  const v = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
  });
  assert.equal(v.venta.estado_fiscal, 'error');
  assert.match(v.venta.fiscal_error, /Rechazo de prueba/);
  assert.match(v.venta.fiscal_error, /10015/, 'el código original de ARCA se conserva');
  assert.equal(comprobantes(e, v.venta_id)[0].estado, 'rechazado');
  const r = await e.s.facturacion.reintentarPendientes();
  assert.equal(r.facturadas, 1);
  assert.equal(comprobantes(e, v.venta_id).filter((c) => c.estado === 'autorizado').length, 1);
  assert.equal(e.arca.estado.ultimo.get('3-6'), 1);
  e.cerrar();
});

test('sin conexión: queda pendiente y el reintento automático la factura al volver internet (con espera creciente)', async () => {
  const e = await entornoRI();
  e.arca.estado.caido = true;
  const v = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
  });
  assert.notEqual(v.venta.estado_fiscal, 'facturada');
  assert.equal(e.s.facturacion.pendientes().length, 1);
  const t0 = e.ctx.reloj().getTime();
  assert.equal((await e.s.facturacion.reintentoAutomatico(t0)).facturadas, 0, 'sigue sin internet');
  assert.equal(
    (await e.s.facturacion.reintentoAutomatico(t0 + 1000)).intentadas,
    0,
    'todavía no le toca (espera de 1 minuto)',
  );
  e.arca.estado.caido = false;
  const r = await e.s.facturacion.reintentoAutomatico(t0 + 61_000);
  assert.equal(r.facturadas, 1);
  assert.equal(e.s.facturacion.pendientes().length, 0);
  e.cerrar();
});

test('timeout después de que ARCA autorizó: se consulta FECompConsultar y NO se emite dos veces', async () => {
  const e = await entornoRI();
  e.arca.estado.timeoutAlSolicitar = true;
  const v = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
  });
  assert.equal(v.venta.estado_fiscal, 'facturada');
  assert.equal(e.arca.estado.solicitudes.length, 1, 'ARCA recibió un solo pedido');
  assert.ok(e.arca.estado.llamadas.includes('FECompConsultar'));
  assert.equal(e.arca.estado.ultimo.get('3-6'), 1);
  assert.equal(factura(e, v.venta_id).numero, 1);
  e.cerrar();
});

test('doble disparo del cobro/facturación: un solo comprobante', async () => {
  const e = await entornoRI();
  const v = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: [{ medio_pago_id: e.efectivo.id, monto: 1_000_000 }],
  });
  assert.equal(v.venta.estado_fiscal, 'no_facturada');
  const [x, y] = await Promise.all([
    e.s.facturacion.facturarVenta(v.venta_id),
    e.s.facturacion.facturarVenta(v.venta_id),
  ]);
  assert.ok(x.ok && y.ok);
  assert.equal(e.arca.estado.solicitudes.length, 1);
  assert.equal(comprobantes(e, v.venta_id).filter((c) => c.clase === 'factura').length, 1);
  await assert.rejects(() => e.s.facturacion.facturarVenta(v.venta_id), /ya está facturada/);
  e.cerrar();
});

test('20 emisiones al mismo tiempo: numeración consecutiva, sin huecos ni repetidos', async () => {
  const e = await entornoRI();
  const ids = [];
  for (let i = 0; i < 20; i++) {
    const v = await e.vender({
      items: [{ producto_id: e.bondiola.id, cantidad: 100 + i }],
      pagos: [{ medio_pago_id: e.efectivo.id, monto: 100_000 + i * 1000 }],
    });
    ids.push(v.venta_id);
  }
  await Promise.all(ids.map((id) => e.s.facturacion.facturarVenta(id)));
  const numeros = ids.map((id) => factura(e, id).numero).sort((a, b) => a - b);
  assert.deepEqual(
    numeros,
    Array.from({ length: 20 }, (_, i) => i + 1),
  );
  e.cerrar();
});

test('activar el modo RI en medio de ventas: no se pierde ninguna y cada una sale con su condición', async () => {
  const e = crearEntorno({ condicion: 'monotributo' });
  const p = e.producto({ nombre: 'BONDIOLA' });
  const item = [{ producto_id: p.id, cantidad: 1000 }];
  const lanzadas = [];
  for (let i = 0; i < 6; i++) lanzadas.push(e.vender({ items: item, pagos: pago(e, 1_000_000) }));
  const activacion = e.s.facturacion.activarRI({ confirmacion: ACTIVAR });
  for (let i = 0; i < 6; i++) lanzadas.push(e.vender({ items: item, pagos: pago(e, 1_000_000) }));
  const [resultados] = await Promise.all([Promise.all(lanzadas), activacion]);
  await e.s.facturacion.reintentarPendientes(); // por si alguna quedó a mitad
  for (const r of resultados) {
    const f = factura(e, r.venta_id);
    assert.ok(f, `la venta ${r.venta_id} quedó sin factura`);
    assert.equal(f.punto_venta, f.letra === 'C' ? 2 : 3, 'cada comprobante usa el PV de su condición');
    assert.ok(['C', 'B'].includes(f.letra));
    assert.equal(comprobantes(e, r.venta_id).filter((c) => c.clase === 'factura').length, 1);
  }
  // Desde que está activado, ya no se emite ninguna C.
  const despues = await e.vender({ items: item, pagos: pago(e, 1_000_000) });
  assert.equal(factura(e, despues.venta_id).letra, 'B');
  e.cerrar();
});

test('un comprobante autorizado no se puede borrar de la base', async () => {
  const e = await entornoRI();
  const v = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
  });
  assert.throws(
    () => e.ctx.db.prepare('DELETE FROM comprobantes WHERE id = ?').run(factura(e, v.venta_id).id),
    /no se puede borrar/,
  );
  e.cerrar();
});

test('REPORTES: resumen fiscal con las notas de crédito restando y Libro IVA Ventas', async () => {
  const e = await entornoRI();
  const a = await e.vender({
    items: [{ producto_id: e.bondiola.id, cantidad: 1000 }],
    pagos: pago(e, 1_000_000),
    receptor: receptorA(),
  });
  await e.vender({ items: [{ producto_id: e.carbon.id, cantidad: 2 }], pagos: pago(e, 1_000_000) });
  await e.s.ventas.anular(a.venta_id, { motivo: 'prueba', codigo: CODIGO_ANULACION });
  const hoy = e.ctx.hoy();
  const r = e.s.fiscal.resumen(`${hoy} 00:00:00`, `${hoy} 23:59:60`);
  assert.equal(
    r.totales.total,
    1_000_000,
    'Factura A (+1.000.000) + Factura B (+1.000.000) - NC A (1.000.000)',
  );
  assert.equal(r.totales.neto + r.totales.iva + r.totales.exento_no_gravado, r.totales.total);
  const libro = e.s.fiscal.libroIva({ mes: hoy.slice(0, 7), puntoVenta: 3 });
  assert.equal(libro.length, 3);
  assert.equal(
    libro.reduce((s, f) => s + f.total, 0),
    1_000_000,
  );
  const nc = libro.find((f) => f.tipo === 'Nota de crédito A');
  assert.equal(nc.total, -1_000_000);
  const csv = e.s.fiscal.libroIvaCsv(libro);
  assert.match(csv, /Factura A/);
  assert.match(csv, /-10000,00/);
  // El resumen de caja trae lo mismo.
  assert.equal(e.s.caja.resumen(e.s.caja.abierta().id).fiscal.totales.total, 1_000_000);
  e.cerrar();
});

test('REPORTES: los comprobantes de homologación y simulados no entran en el Libro IVA', async () => {
  const e = crearEntorno({ condicion: 'monotributo', ambiente: 'homologacion' });
  const p = e.producto({ nombre: 'BONDIOLA' });
  await e.vender({ items: [{ producto_id: p.id, cantidad: 1000 }], pagos: pago(e, 1_000_000) });
  assert.equal(e.s.fiscal.libroIva({ mes: e.ctx.hoy().slice(0, 7) }).length, 0);
  e.cerrar();
});
