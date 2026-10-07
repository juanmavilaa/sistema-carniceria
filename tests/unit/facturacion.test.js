import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { crearProducto, limpiarTemporales, medio, nuevoContexto } from '../ayudantes/contexto.js';
import {
  Facturador,
  FacturadorArca,
  FacturadorDeshabilitado,
  FacturadorSimulado,
  FacturacionNoConfigurada,
} from '../../src/facturacion/index.js';
import { AVISO_SIMULADO } from '../../src/facturacion/FacturadorSimulado.js';

after(limpiarTemporales);

async function contextoConVenta(opciones = {}) {
  const ctx = nuevoContexto(opciones);
  const s = ctx.servicios;
  const asado = crearProducto(ctx, { precio: 10000, stock: 50000 });
  s.caja.abrir({ fondo_inicial: 0 });
  const cobrar = (gramos = 1000, extra = {}) =>
    s.ventas.cobrar({
      items: [{ producto_id: asado.id, cantidad: gramos }],
      pagos: [{ medio_pago_id: medio(ctx, 'efectivo'), monto: gramos * 10 * 100 }],
      ...extra,
    });
  return { ctx, s, cobrar };
}

test('interfaz Facturador e implementaciones', async () => {
  const base = new Facturador();
  assert.equal(base.nombre, 'Facturador');
  await assert.rejects(base.emitirComprobante({}), /No implementado/);
  await assert.rejects(base.emitirNotaCredito({}), /No implementado/);
  await assert.rejects(base.ultimoComprobante(1, 11), /No implementado/);
  await assert.rejects(base.estado(), /No implementado/);

  const des = new FacturadorDeshabilitado();
  await assert.rejects(des.emitirComprobante({}), FacturacionNoConfigurada);
  await assert.rejects(des.emitirNotaCredito({}), /nota de crédito/);
  await assert.rejects(des.ultimoComprobante(1, 11), FacturacionNoConfigurada);
  assert.equal((await des.estado()).disponible, false);
  assert.equal(des.nombre, 'Deshabilitado');

  const arca = new FacturadorArca({ cuit: '1', puntoVenta: 1, ambiente: 'homologacion' });
  assert.equal(arca.nombre, 'ARCA');
  await assert.rejects(arca.emitirComprobante({}), /no está implementada/);
  await assert.rejects(arca.emitirNotaCredito({}), /no está implementada/);
  await assert.rejects(arca.ultimoComprobante(1, 11), /no está implementada/);
  assert.equal((await arca.estado()).disponible, false);

  const sim = new FacturadorSimulado({ ultimoNumero: () => 41, hoy: () => '2026-10-07' });
  assert.match(sim.nombre, /Simulado/);
  const r = await sim.emitirComprobante({ punto_venta: 1, tipo_comprobante: 11 });
  assert.equal(r.numero, 42);
  assert.equal(r.simulado, true);
  assert.equal(r.cae.length, 14);
  assert.ok(r.cae.startsWith('0000'));
  assert.equal(r.cae_vencimiento, '2026-10-17');
  assert.equal(r.qr_datos, AVISO_SIMULADO);
  await assert.rejects(
    sim.emitirNotaCredito({ punto_venta: 1, tipo_comprobante: 13 }),
    /comprobante asociado/,
  );
  assert.equal((await sim.estado()).disponible, true);
  const falla = new FacturadorSimulado({ ultimoNumero: () => 0, hoy: () => '2026-10-07', fallar: true });
  await assert.rejects(falla.emitirComprobante({}), /Error simulado/);
});

test('con FacturadorDeshabilitado: la venta queda no facturada', async () => {
  const { s, cobrar } = await contextoConVenta();
  const v = await cobrar();
  assert.equal(v.venta.estado_fiscal, 'no_facturada');
  await assert.rejects(
    s.facturacion.facturarVenta(v.venta_id),
    (e) => e.codigo === 'FACTURACION_NO_CONFIGURADA',
  );
  assert.equal(s.ventas.obtener(v.venta_id).estado_fiscal, 'no_facturada');
  const est = await s.facturacion.estado();
  assert.equal(est.disponible, false);
  assert.ok(est.faltantes.includes('CUIT del comercio'));
  // "facturar todas" con modo deshabilitado no intenta facturar
  s.configuracion.guardar({ facturacion: { facturar_todas: true } });
  assert.equal((await cobrar()).venta.estado_fiscal, 'no_facturada');
});

test('con FacturadorSimulado: factura C, numeración, nota de crédito al anular', async () => {
  const { s, cobrar } = await contextoConVenta();
  s.configuracion.guardar({ facturacion: { modo: 'simulado', cuit: '30712345671', punto_venta: 2 } });
  const v1 = await cobrar();
  await assert.rejects(s.facturacion.facturarVenta(999), /No se encontró/);
  const f1 = await s.facturacion.facturarVenta(v1.venta_id);
  assert.equal(f1.ok, true);
  assert.equal(f1.venta.estado_fiscal, 'facturada');
  const comp = f1.venta.comprobantes[0];
  assert.equal(comp.letra, 'C');
  assert.equal(comp.tipo_comprobante, 11);
  assert.equal(comp.numero, 1);
  assert.equal(comp.simulado, 1);
  assert.equal(comp.importe_iva, 0);
  await assert.rejects(s.facturacion.facturarVenta(v1.venta_id), /ya está facturada/);

  // Facturar todas automáticamente
  s.configuracion.guardar({ facturacion: { facturar_todas: true } });
  const v2 = await cobrar(2000);
  assert.equal(v2.venta.estado_fiscal, 'facturada');
  assert.equal(v2.venta.comprobantes[0].numero, 2);

  // Anulación emite nota de crédito
  const anulada = await s.ventas.anular(v2.venta_id, { motivo: 'Devolución' }, { autorizado: true });
  const nc = anulada.comprobantes.find((c) => c.clase === 'nota_credito');
  assert.equal(nc.tipo_comprobante, 13);
  assert.equal(nc.numero, 1);
  assert.equal(nc.comprobante_asociado_id, v2.venta.comprobantes[0].id);
  await assert.rejects(s.facturacion.facturarVenta(v2.venta_id), /anulada/);
});

test('responsable inscripto: factura A con CUIT, B a consumidor final y umbral de identificación', async () => {
  const { s, cobrar } = await contextoConVenta();
  s.configuracion.guardar({
    facturacion: {
      modo: 'simulado',
      condicion_fiscal: 'responsable_inscripto',
      cuit: '30712345671',
      punto_venta: 1,
    },
  });
  let est = await s.facturacion.estado();
  assert.ok(est.faltantes.some((f) => /verificar valor vigente/.test(f)));
  const vA = await cobrar();
  const fA = await s.facturacion.facturarVenta(vA.venta_id, {
    tipo_doc: 'CUIT',
    nro_doc: '30712345671',
    condicion_iva: 'responsable_inscripto',
    nombre: 'Restaurante SA',
  });
  const cA = fA.venta.comprobantes[0];
  assert.equal(cA.letra, 'A');
  assert.equal(cA.importe_neto + cA.importe_iva, cA.importe_total);
  assert.equal(cA.importe_neto, Math.round((1000000 * 10000) / 12100));
  const vB = await cobrar();
  assert.equal((await s.facturacion.facturarVenta(vB.venta_id)).venta.comprobantes[0].letra, 'B');

  s.configuracion.guardar({ facturacion: { umbral_identificacion_b: 1500000 } });
  est = await s.facturacion.estado();
  assert.equal(
    est.faltantes.some((f) => /verificar valor vigente/.test(f)),
    false,
  );
  const grande = await cobrar(2000);
  await assert.rejects(
    s.facturacion.facturarVenta(grande.venta_id),
    (e) => e.codigo === 'RECEPTOR_REQUERIDO',
  );
  await assert.rejects(
    s.facturacion.facturarVenta(grande.venta_id, { tipo_doc: 'DNI', nro_doc: '12' }),
    /DNI/,
  );
  await assert.rejects(
    s.facturacion.facturarVenta(grande.venta_id, { tipo_doc: 'CUIT', nro_doc: '12' }),
    /CUIT/,
  );
  const ok = await s.facturacion.facturarVenta(grande.venta_id, {
    tipo_doc: 'DNI',
    nro_doc: '30123456',
    nombre: 'Juan',
  });
  assert.equal(ok.venta.receptor_nro_doc, '30123456');
});

test('error de comunicación: queda pendiente y se reintenta desde la cola', async () => {
  let fallar = true;
  const fabrica = () => {
    const f = new FacturadorSimulado({ ultimoNumero: () => 0, hoy: () => '2026-10-07' });
    f.fallar = fallar;
    return f;
  };
  const { s, cobrar } = await contextoConVenta({ fabricaFacturador: fabrica });
  s.configuracion.guardar({
    facturacion: { modo: 'simulado', punto_venta: 1, cuit: '30712345671', facturar_todas: true },
  });
  const v = await cobrar();
  assert.equal(v.venta.estado_fiscal, 'error');
  assert.ok(v.advertencias.some((a) => /pendientes de facturar/.test(a)));
  assert.equal(s.facturacion.pendientes().length, 1);
  assert.equal((await s.facturacion.estado()).pendientes, 1);
  const r1 = await s.facturacion.reintentarPendientes();
  assert.equal(r1.con_error, 1);
  fallar = false;
  const r2 = await s.facturacion.reintentarPendientes();
  assert.equal(r2.facturadas, 1);
  assert.equal(s.facturacion.pendientes().length, 0);
  const venta = s.ventas.obtener(v.venta_id);
  assert.equal(venta.estado_fiscal, 'facturada');
  assert.equal(venta.comprobantes.length, 1, 'no quedan intentos duplicados');

  // Anular venta con error fiscal (sin CAE) no necesita nota de crédito
  fallar = true;
  const v2 = await cobrar();
  assert.equal(v2.venta.estado_fiscal, 'error');
  const an = await s.ventas.anular(v2.venta_id, { motivo: 'x' }, { autorizado: true });
  assert.equal(an.estado_fiscal, 'no_facturada');
  // Nota de crédito que falla: la venta no se anula
  await assert.rejects(
    s.ventas.anular(v.venta_id, { motivo: 'x' }, { autorizado: true }),
    /La venta NO se anuló/,
  );
  assert.equal(s.ventas.obtener(v.venta_id).estado, 'completada');
});

test('venta facturada con la facturación deshabilitada después: la anulación se bloquea', async () => {
  const { s, cobrar } = await contextoConVenta();
  s.configuracion.guardar({ facturacion: { modo: 'simulado', punto_venta: 1 } });
  const v = await cobrar();
  await s.facturacion.facturarVenta(v.venta_id);
  s.configuracion.guardar({ facturacion: { modo: 'deshabilitado' } });
  await assert.rejects(s.ventas.anular(v.venta_id, { motivo: 'x' }, { autorizado: true }), /nota de crédito/);
  assert.equal(s.ventas.obtener(v.venta_id).estado, 'completada');
  const r = await s.facturacion.reintentarPendientes();
  assert.equal(r.total, 0);
});

test('facturar sin punto de venta o en modo ARCA no implementado', async () => {
  const { s, cobrar } = await contextoConVenta();
  s.configuracion.guardar({ facturacion: { modo: 'simulado' } });
  const v = await cobrar();
  await assert.rejects(s.facturacion.facturarVenta(v.venta_id), /punto de venta/);
  s.configuracion.guardar({ facturacion: { modo: 'arca', punto_venta: 1 } });
  await assert.rejects(
    s.facturacion.facturarVenta(v.venta_id),
    (e) => e.codigo === 'FACTURACION_NO_CONFIGURADA',
  );
  assert.equal(s.ventas.obtener(v.venta_id).estado_fiscal, 'no_facturada');
  const est = await s.facturacion.estado();
  assert.ok(est.faltantes.includes('Certificado digital'));
  // reintentar con no configurada corta enseguida
  s.configuracion.guardar({ facturacion: { modo: 'simulado', punto_venta: 1, facturar_todas: false } });
  s.configuracion.guardar({ facturacion: { modo: 'arca' } });
  assert.equal((await s.facturacion.reintentarPendientes()).total, 0);
});

test('carga de certificado y clave (nunca se exponen)', () => {
  const ctx = nuevoContexto();
  const f = ctx.servicios.facturacion;
  assert.equal(f.estadoCertificados().certificado.cargado, false);
  assert.throws(() => f.guardarArchivo('certificado', 'hola'), /PEM/);
  assert.throws(() => f.guardarArchivo('otro', '-----BEGIN'), /inválido/);
  assert.throws(() => f.guardarArchivo('clave', `-----BEGIN${'x'.repeat(20001)}`), /grande/);
  const est = f.guardarArchivo('certificado', '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----');
  assert.equal(est.certificado.cargado, true);
  assert.equal(JSON.stringify(est).includes('abc'), false);
  f.guardarArchivo('clave', '-----BEGIN PRIVATE KEY-----\nxyz\n-----END PRIVATE KEY-----');
  assert.equal(f.estadoCertificados().clave.cargado, true);
  assert.equal(f.tipoComprobante('nota_credito', null).tipo, 13);
});
