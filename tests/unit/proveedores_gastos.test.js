import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { limpiarTemporales, medio, nuevoContexto } from '../ayudantes/contexto.js';
import { cuitValido } from '../../src/lib/cuit.js';

after(limpiarTemporales);

test('CUIT', () => {
  assert.equal(cuitValido('30-71234567-1'), true);
  assert.equal(cuitValido('20287654325'), true);
  assert.equal(cuitValido('20-28765432-4'), false);
  assert.equal(cuitValido('123'), false);
  assert.equal(cuitValido(null), false);
});

test('proveedores: alta, edición y validaciones', () => {
  const ctx = nuevoContexto();
  const p = ctx.servicios.proveedores;
  const prov = p.crear({
    razon_social: ' Frigorífico Don Luis ',
    cuit: '30-71234567-1',
    telefono: '11 5555',
    rubro: 'Vacuno',
    notas: 'Entrega martes',
  });
  assert.equal(prov.razon_social, 'Frigorífico Don Luis');
  assert.equal(prov.cuit, '30712345671');
  assert.equal(prov.saldo, 0);
  assert.throws(() => p.crear({ razon_social: '' }), /razón social/);
  assert.throws(() => p.crear({ razon_social: 'X', cuit: '30-71234567-2' }), /CUIT/);
  assert.equal(p.actualizar(prov.id, { telefono: '11 6666', activo: false }).telefono, '11 6666');
  assert.throws(() => p.obtener(999), /No se encontró/);
  assert.equal(p.listar().length, 1);
});

test('compras, pagos parciales, saldo, cuenta corriente y deudas', () => {
  const ctx = nuevoContexto();
  const s = ctx.servicios;
  const efectivo = medio(ctx, 'efectivo');
  const transferencia = medio(ctx, 'transferencia');
  const prov = s.proveedores.crear({ razon_social: 'Granja' });
  const otro = s.proveedores.crear({ razon_social: 'Otro' });
  const c1 = s.proveedores.crearCompra({
    proveedor_id: prov.id,
    fecha: '2026-10-01',
    numero_comprobante: 'A-1',
    total: 10000000,
  });
  const c2 = s.proveedores.crearCompra({ proveedor_id: prov.id, total: 5000000 });
  assert.equal(c1.saldo, 10000000);
  assert.throws(() => s.proveedores.crearCompra({ proveedor_id: prov.id, total: 0 }), /mayor a cero/);
  assert.throws(() => s.proveedores.crearCompra({ proveedor_id: 999, total: 1 }), /No se encontró/);
  assert.throws(
    () => s.proveedores.crearCompra({ proveedor_id: prov.id, total: 1, ingreso_id: 999 }),
    /No se encontró/,
  );

  // Pago parcial por transferencia (no toca la caja)
  const p1 = s.proveedores.registrarPago({
    proveedor_id: prov.id,
    compra_id: c1.id,
    monto: 4000000,
    medio_pago_id: transferencia,
  });
  assert.equal(p1.caja_movimiento_id, null);
  assert.equal(s.proveedores.obtenerCompra(c1.id).saldo, 6000000);
  assert.equal(s.proveedores.obtener(prov.id).saldo, 11000000);

  // Pago en efectivo desde la caja: necesita caja abierta
  assert.throws(
    () => s.proveedores.registrarPago({ proveedor_id: prov.id, monto: 100, medio_pago_id: efectivo }),
    (e) => e.codigo === 'CAJA_CERRADA',
  );
  const caja = s.caja.abrir({ fondo_inicial: 10000000 }).caja;
  const p2 = s.proveedores.registrarPago({
    proveedor_id: prov.id,
    compra_id: c2.id,
    monto: 5000000,
    medio_pago_id: efectivo,
  });
  assert.ok(p2.caja_movimiento_id);
  const esperadoEf = () =>
    s.caja.resumen(caja.id).por_medio.find((m) => m.medio_pago_id === efectivo).esperado;
  assert.equal(esperadoEf(), 5000000);
  assert.equal(s.caja.resumen(caja.id).totales.pagos_proveedores, 5000000);
  // Efectivo que no sale de la caja
  const p3 = s.proveedores.registrarPago({
    proveedor_id: prov.id,
    monto: 1000000,
    medio_pago_id: efectivo,
    desde_caja: false,
  });
  assert.equal(p3.caja_movimiento_id, null);

  assert.throws(
    () =>
      s.proveedores.registrarPago({
        proveedor_id: prov.id,
        compra_id: c1.id,
        monto: 6000001,
        medio_pago_id: transferencia,
      }),
    /supera lo que falta/,
  );
  assert.throws(
    () =>
      s.proveedores.registrarPago({ proveedor_id: prov.id, monto: 99999999, medio_pago_id: transferencia }),
    /supera la deuda/,
  );
  assert.throws(
    () =>
      s.proveedores.registrarPago({
        proveedor_id: otro.id,
        compra_id: c1.id,
        monto: 1,
        medio_pago_id: transferencia,
      }),
    /otro proveedor/,
  );
  assert.throws(
    () => s.proveedores.registrarPago({ proveedor_id: prov.id, monto: 0, medio_pago_id: transferencia }),
    /mayor a cero/,
  );

  const cc = s.proveedores.cuentaCorriente(prov.id);
  assert.equal(cc.saldo, 5000000);
  assert.deepEqual(
    cc.movimientos.map((m) => [m.tipo, m.saldo]),
    [
      ['compra', 10000000],
      ['compra', 15000000],
      ['pago', 11000000],
      ['pago', 6000000],
      ['pago', 5000000],
    ],
  );
  const deudas = s.proveedores.deudas();
  assert.equal(deudas.total, 5000000);
  assert.equal(deudas.proveedores.length, 1);
  assert.equal(deudas.compras_pendientes.length, 1);
  assert.equal(s.proveedores.listarPagos({ proveedor_id: prov.id }).length, 3);

  // Eliminar pago que salió de la caja abierta: se devuelve el dinero
  assert.throws(
    () => s.proveedores.eliminarPago(p2.id),
    (e) => e.codigo === 'PIN_REQUERIDO',
  );
  s.proveedores.eliminarPago(p2.id, { autorizado: true });
  assert.equal(esperadoEf(), 10000000);
  assert.throws(() => s.proveedores.eliminarPago(p2.id, { autorizado: true }), /No se encontró/);
  assert.throws(() => s.proveedores.eliminarCompra(c1.id, { autorizado: true }), /tiene pagos/);
  assert.throws(
    () => s.proveedores.eliminarCompra(c1.id),
    (e) => e.codigo === 'PIN_REQUERIDO',
  );
  s.proveedores.eliminarCompra(c2.id, { autorizado: true });
  assert.throws(() => s.proveedores.eliminarCompra(c2.id, { autorizado: true }), /No se encontró/);
  assert.throws(() => s.proveedores.obtenerCompra(c2.id), /No se encontró/);

  // Pago desde una caja ya cerrada no se puede eliminar
  const c3 = s.proveedores.crearCompra({ proveedor_id: otro.id, total: 100000 });
  const p4 = s.proveedores.registrarPago({
    proveedor_id: otro.id,
    compra_id: c3.id,
    monto: 100000,
    medio_pago_id: efectivo,
  });
  s.caja.cerrar({ contados: [] });
  assert.throws(() => s.proveedores.eliminarPago(p4.id, { autorizado: true }), /ya se cerró/);
  assert.equal(s.caja.verificarIntegridad(caja.id).ok, true);
});

test('gastos con y sin caja', () => {
  const ctx = nuevoContexto();
  const s = ctx.servicios;
  const efectivo = medio(ctx, 'efectivo');
  const debito = medio(ctx, 'debito');
  const luz = s.categorias.listar('gasto').find((c) => c.nombre === 'Luz');
  const vacuno = s.categorias.listar('producto')[0];
  const g1 = s.gastos.crear({
    categoria_id: luz.id,
    monto: 4500000,
    medio_pago_id: debito,
    nota: 'Factura septiembre',
    fecha: '2026-10-05',
  });
  assert.equal(g1.categoria, 'Luz');
  assert.equal(g1.caja_movimiento_id, null);
  assert.throws(
    () => s.gastos.crear({ categoria_id: luz.id, monto: 100, medio_pago_id: efectivo }),
    (e) => e.codigo === 'CAJA_CERRADA',
  );
  const caja = s.caja.abrir({ fondo_inicial: 1000000 }).caja;
  const g2 = s.gastos.crear({ categoria_id: luz.id, monto: 200000, medio_pago_id: efectivo, nota: 'Bolsas' });
  assert.ok(g2.caja_movimiento_id);
  assert.equal(s.caja.resumen(caja.id).totales.gastos, 200000);
  assert.equal(
    s.gastos.crear({ categoria_id: luz.id, monto: 100, medio_pago_id: efectivo, desde_caja: false })
      .caja_movimiento_id,
    null,
  );
  assert.throws(
    () => s.gastos.crear({ categoria_id: luz.id, monto: 0, medio_pago_id: debito }),
    /mayor a cero/,
  );
  assert.throws(
    () => s.gastos.crear({ categoria_id: vacuno.id, monto: 10, medio_pago_id: debito }),
    /categoría de gasto/,
  );
  assert.throws(
    () => s.gastos.crear({ categoria_id: 999, monto: 10, medio_pago_id: debito }),
    /categoría de gasto/,
  );
  assert.equal(s.gastos.listar().length, 3);
  assert.equal(s.gastos.listar({ desde: '2026-10-06', hasta: '2026-10-07' }).length, 2);
  assert.equal(s.gastos.listar({ categoria_id: luz.id }).length, 3);
  assert.throws(
    () => s.gastos.eliminar(g2.id),
    (e) => e.codigo === 'PIN_REQUERIDO',
  );
  s.gastos.eliminar(g2.id, { autorizado: true });
  assert.equal(s.caja.resumen(caja.id).por_medio.find((m) => m.medio_pago_id === efectivo).esperado, 1000000);
  s.gastos.eliminar(g1.id, { autorizado: true });
  assert.throws(() => s.gastos.obtener(g1.id), /No se encontró/);
  const g3 = s.gastos.crear({ categoria_id: luz.id, monto: 500, medio_pago_id: efectivo });
  s.caja.cerrar({ contados: [] });
  assert.throws(() => s.gastos.eliminar(g3.id, { autorizado: true }), /ya se cerró/);
  assert.ok(s.auditoria.listar().some((a) => a.accion === 'gasto_eliminado'));
});
