import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALICUOTAS,
  agruparPorAlicuota,
  calcularComprobante,
  ErrorReceptor,
  letraParaReceptor,
  netoDe,
  prorratear,
  validarReceptorFiscal,
} from '../../src/facturacion/iva.js';

const CUIT_VALIDO = '30500010912';

test('la letra depende de la condición del comercio y del receptor', () => {
  // Monotributo: siempre C, como hasta ahora.
  for (const c of ['responsable_inscripto', 'monotributo', 'consumidor_final', 'exento'])
    assert.equal(letraParaReceptor('monotributo', { condicion_iva: c }), 'C');
  // Responsable Inscripto: A para inscripto y monotributista; B para el resto.
  assert.equal(letraParaReceptor('responsable_inscripto', { condicion_iva: 'responsable_inscripto' }), 'A');
  assert.equal(letraParaReceptor('responsable_inscripto', { condicion_iva: 'monotributo' }), 'A');
  assert.equal(letraParaReceptor('responsable_inscripto', { condicion_iva: 'consumidor_final' }), 'B');
  assert.equal(letraParaReceptor('responsable_inscripto', { condicion_iva: 'exento' }), 'B');
  assert.equal(letraParaReceptor('responsable_inscripto', { condicion_iva: 'no_alcanzado' }), 'B');
  assert.equal(letraParaReceptor('responsable_inscripto', null), 'B');
});

test('receptor: CUIT con dígito verificador, Factura A exige CUIT, y umbral de identificación', () => {
  const umbral = 1_000_000_000; // $ 10.000.000
  assert.throws(
    () =>
      validarReceptorFiscal({
        letra: 'A',
        receptor: { tipo_doc: 'CUIT', nro_doc: '30500010913', condicion_iva: 'responsable_inscripto' },
        total: 100,
        umbral,
      }),
    ErrorReceptor,
  );
  assert.throws(
    () =>
      validarReceptorFiscal({
        letra: 'A',
        receptor: { tipo_doc: 'DNI', nro_doc: '12345678', condicion_iva: 'responsable_inscripto' },
        total: 100,
        umbral,
      }),
    /Factura A/,
  );
  assert.doesNotThrow(() =>
    validarReceptorFiscal({
      letra: 'A',
      receptor: { tipo_doc: 'CUIT', nro_doc: CUIT_VALIDO, condicion_iva: 'monotributo' },
      total: 100,
      umbral,
    }),
  );
  // Consumidor final: se puede sin identificar hasta el umbral; desde el umbral hay que identificarlo.
  assert.doesNotThrow(() => validarReceptorFiscal({ letra: 'B', receptor: null, total: umbral - 1, umbral }));
  assert.throws(
    () => validarReceptorFiscal({ letra: 'B', receptor: null, total: umbral, umbral }),
    (e) => e.codigo === 'RECEPTOR_REQUERIDO',
  );
  // Si el cliente pide CUIT, siempre se puede, aunque no llegue al umbral.
  assert.doesNotThrow(() =>
    validarReceptorFiscal({
      letra: 'B',
      receptor: { tipo_doc: 'CUIT', nro_doc: CUIT_VALIDO, condicion_iva: 'consumidor_final' },
      total: 100,
      umbral,
    }),
  );
  assert.doesNotThrow(() =>
    validarReceptorFiscal({
      letra: 'B',
      receptor: { tipo_doc: 'DNI', nro_doc: '12345678' },
      total: umbral * 2,
      umbral,
    }),
  );
});

test('prorratear reparte sin perder ni sobrar centavos', () => {
  for (let i = 0; i < 2000; i++) {
    const n = 1 + Math.floor(Math.random() * 8);
    const pesos = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 500_000));
    const total = Math.floor(Math.random() * 3_000_000);
    const partes = prorratear(total, pesos);
    assert.equal(
      partes.reduce((s, p) => s + p, 0),
      total,
    );
    assert.ok(partes.every((p) => Number.isInteger(p) && p >= 0));
  }
});

test('neto = round(total / (1 + a)) y IVA = total - neto, para muchos importes aleatorios', () => {
  const ids = [3, 4, 5, 6, 8, 9];
  for (let i = 0; i < 20_000; i++) {
    const total = 1 + Math.floor(Math.random() * 1_000_000_00);
    const a = ALICUOTAS[ids[i % ids.length]].tasa;
    const neto = netoDe(total, a);
    // el neto es el centavo más cercano a total / (1 + a)
    assert.ok(Math.abs(neto - (total * 10000) / (10000 + a)) <= 0.5 + 1e-9, `total ${total} alícuota ${a}`);
    assert.equal(neto + (total - neto), total);
    assert.ok(total - neto >= 0);
  }
});

test('comprobante multi-alícuota: neto + IVA + no gravado + exento = total, al centavo', () => {
  const ids = [1, 2, 3, 4, 5, 6, 8, 9];
  for (let corrida = 0; corrida < 3000; corrida++) {
    const cantidadItems = 1 + Math.floor(Math.random() * 6);
    const items = Array.from({ length: cantidadItems }, (_, i) => {
      const importe = 100 + Math.floor(Math.random() * 5_000_000);
      return {
        descripcion: `Ítem ${i}`,
        cantidad: 1000,
        unidad: 'kg',
        precio_unitario: importe,
        importe,
        alicuota_id: ids[Math.floor(Math.random() * ids.length)],
        producto_id: i + 1,
      };
    });
    const subtotal = items.reduce((s, i) => s + i.importe, 0);
    // Descuento y/o pago parcial: lo que se factura es menos que la suma de los ítems.
    const monto = Math.max(1, subtotal - Math.floor(Math.random() * subtotal * 0.5));
    const c = calcularComprobante({ items, montoFacturar: monto });
    assert.equal(c.importe_total, monto);
    assert.equal(c.importe_neto + c.importe_iva + c.importe_no_gravado + c.importe_exento, monto);
    assert.equal(
      c.iva_detalle.reduce((s, a) => s + a.base, 0),
      c.importe_neto,
    );
    assert.equal(
      c.iva_detalle.reduce((s, a) => s + a.importe, 0),
      c.importe_iva,
    );
    assert.equal(
      c.items.reduce((s, i) => s + i.importe, 0),
      monto,
      'los ítems suman lo facturado',
    );
    for (const a of c.iva_detalle)
      assert.equal(
        a.base,
        netoDe(
          c.items.filter((i) => i.alicuota_id === a.id).reduce((s, i) => s + i.importe, 0),
          a.tasa,
        ),
      );
    // no gravado y exento nunca aparecen en el array Iva
    assert.ok(c.iva_detalle.every((a) => ALICUOTAS[a.id].tipo === 'gravado'));
  }
});

test('descuento prorrateado entre alícuotas y producto por kilo', () => {
  const items = [
    {
      descripcion: 'Bondiola',
      cantidad: 1250,
      unidad: 'kg',
      precio_unitario: 1_000_000,
      importe: 1_250_000,
      alicuota_id: 4,
      producto_id: 1,
    },
    {
      descripcion: 'Carbón',
      cantidad: 2,
      unidad: 'unidad',
      precio_unitario: 500_000,
      importe: 1_000_000,
      alicuota_id: 5,
      producto_id: 2,
    },
  ];
  const subtotal = 2_250_000;
  const c = calcularComprobante({ items, montoFacturar: 2_025_000 }); // 10 % de descuento
  assert.deepEqual(
    c.items.map((i) => i.importe),
    [1_125_000, 900_000],
  );
  assert.equal(c.items[0].importe + c.items[1].importe, 2_025_000);
  assert.deepEqual(
    c.iva_detalle.map((a) => a.id),
    [4, 5],
  );
  assert.equal(agruparPorAlicuota(c.items).importe_total, 2_025_000);
  assert.ok(subtotal > 2_025_000);
});

test('una venta sin alícuota cargada usa 10,5 % (producto) o 21 % (importe manual)', () => {
  const c = calcularComprobante({
    items: [
      {
        descripcion: 'A',
        cantidad: 1,
        unidad: 'unidad',
        precio_unitario: 10_000,
        importe: 10_000,
        producto_id: 5,
      },
      {
        descripcion: 'Manual',
        cantidad: 1,
        unidad: 'unidad',
        precio_unitario: 10_000,
        importe: 10_000,
        producto_id: null,
      },
    ],
    montoFacturar: 20_000,
  });
  assert.deepEqual(
    c.iva_detalle.map((a) => a.id),
    [4, 5],
  );
});
