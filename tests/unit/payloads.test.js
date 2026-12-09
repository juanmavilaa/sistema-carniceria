import { test } from 'node:test';
import assert from 'node:assert/strict';
import { construirDetalle } from '../../src/facturacion/FacturadorArca.js';
import { claseDeTipo, elegirCondicion, ParametrosArca } from '../../src/facturacion/arca/parametros.js';
import { ClienteWsfe } from '../../src/facturacion/arca/wsfe.js';
import { calcularComprobante } from '../../src/facturacion/iva.js';
import { crearArcaFalso } from '../ayudas/arcaFalso.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { fixture } = crearArcaFalso();
const CUIT = '20321812946';
const idDe = (clase, clave) => elegirCondicion(fixture.condiciones[clase], clave);

const base = (extra) => ({ concepto: 1, fecha: '2026-12-01', receptor: { tipo_doc: 'CF' }, ...extra });
const valor = (xml, nombre) => new RegExp(`<ar:${nombre}>([^<]*)</ar:${nombre}>`).exec(xml)?.[1];

test('la condición del receptor sale de la tabla de ARCA (no está escrita en el código)', () => {
  assert.equal(idDe('B', 'consumidor_final'), 5);
  assert.equal(idDe('C', 'consumidor_final'), 5);
  assert.equal(idDe('A', 'responsable_inscripto'), 1);
  assert.equal(idDe('A', 'monotributo'), 6);
  assert.equal(idDe('B', 'exento'), 4);
  assert.equal(idDe('B', 'no_alcanzado'), 15);
  // Una condición que ARCA no admite en esa clase no se inventa.
  assert.equal(idDe('A', 'consumidor_final'), null);
  // Si ARCA cambiara los números, el sistema los sigue: tabla alternativa.
  assert.equal(elegirCondicion([{ id: 99, descripcion: 'Consumidor Final' }], 'consumidor_final'), 99);
});

test('Factura C (monotributo): idéntica a la de siempre, con CondicionIVAReceptorId', () => {
  const s = base({ tipo_comprobante: 11, importe_total: 1234500, importe_neto: 1234500, importe_iva: 0 });
  const { xml } = construirDetalle(s, 1568, { cuit: CUIT, condicionId: idDe('C', 'consumidor_final') });
  // Exactamente lo que armaba el sistema antes de este cambio (el orden de los campos lo fija ARCA).
  assert.equal(
    xml,
    '<ar:Concepto>1</ar:Concepto><ar:DocTipo>99</ar:DocTipo><ar:DocNro>0</ar:DocNro><ar:CbteDesde>1568</ar:CbteDesde><ar:CbteHasta>1568</ar:CbteHasta><ar:CbteFch>20261201</ar:CbteFch>' +
      '<ar:ImpTotal>12345.00</ar:ImpTotal><ar:ImpTotConc>0.00</ar:ImpTotConc><ar:ImpNeto>12345.00</ar:ImpNeto><ar:ImpOpEx>0.00</ar:ImpOpEx><ar:ImpTrib>0.00</ar:ImpTrib><ar:ImpIVA>0.00</ar:ImpIVA>' +
      '<ar:MonId>PES</ar:MonId><ar:MonCotiz>1</ar:MonCotiz><ar:CondicionIVAReceptorId>5</ar:CondicionIVAReceptorId>',
  );
  assert.ok(!xml.includes('<ar:Iva>'));
});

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

test('Factura B: array Iva, receptor consumidor final y totales que cierran', () => {
  const c = calcularComprobante({ items, montoFacturar: 2_250_000 });
  const s = base({ tipo_comprobante: 6, ...c });
  const { xml, docTipo, docNro } = construirDetalle(s, 1, {
    cuit: CUIT,
    condicionId: idDe('B', 'consumidor_final'),
  });
  assert.equal(docTipo, 99);
  assert.equal(docNro, '0');
  assert.equal(valor(xml, 'CondicionIVAReceptorId'), '5');
  assert.equal(xml.match(/<ar:AlicIva>/g).length, 2, 'una línea de IVA por alícuota');
  const suma = ['ImpTotConc', 'ImpNeto', 'ImpOpEx', 'ImpTrib', 'ImpIVA'].reduce(
    (t, k) => t + Number(valor(xml, k)),
    0,
  );
  assert.equal(suma.toFixed(2), valor(xml, 'ImpTotal'));
});

test('Factura A: CUIT del receptor, condición inscripto y monotributista', () => {
  const c = calcularComprobante({ items, montoFacturar: 2_250_000 });
  for (const [cond, esperado] of [
    ['responsable_inscripto', '1'],
    ['monotributo', '6'],
  ]) {
    const s = base({
      tipo_comprobante: 1,
      ...c,
      receptor: { tipo_doc: 'CUIT', nro_doc: '30-50001091-2', condicion_iva: cond },
    });
    const { xml, docTipo, docNro } = construirDetalle(s, 7, { cuit: CUIT, condicionId: idDe('A', cond) });
    assert.equal(docTipo, 80);
    assert.equal(docNro, '30500010912');
    assert.equal(valor(xml, 'CondicionIVAReceptorId'), esperado);
  }
});

test('Notas de crédito A y B: comprobante asociado y condición del receptor', () => {
  const c = calcularComprobante({ items: [items[0]], montoFacturar: 1_250_000 });
  for (const [tipo, clase, receptor] of [
    [3, 'A', { tipo_doc: 'CUIT', nro_doc: '30500010912', condicion_iva: 'responsable_inscripto' }],
    [8, 'B', { tipo_doc: 'CF', condicion_iva: 'consumidor_final' }],
  ]) {
    const s = base({
      tipo_comprobante: tipo,
      ...c,
      receptor,
      comprobante_asociado: {
        tipo_comprobante: tipo === 3 ? 1 : 6,
        punto_venta: 3,
        numero: 12,
        fecha: '2026-12-01',
      },
    });
    const { xml } = construirDetalle(s, 4, { cuit: CUIT, condicionId: idDe(clase, receptor.condicion_iva) });
    assert.match(
      xml,
      /<ar:CbtesAsoc><ar:CbteAsoc><ar:Tipo>(1|6)<\/ar:Tipo><ar:PtoVta>3<\/ar:PtoVta><ar:Nro>12<\/ar:Nro><ar:Cuit>20321812946<\/ar:Cuit><ar:CbteFch>20261201<\/ar:CbteFch>/,
    );
    assert.ok(valor(xml, 'CondicionIVAReceptorId'));
    assert.ok(
      xml.indexOf('CondicionIVAReceptorId') < xml.indexOf('CbtesAsoc'),
      'el orden de los campos es el del esquema',
    );
  }
});

test('importes que no cierran se rechazan antes de mandarlos a ARCA', () => {
  const s = base({
    tipo_comprobante: 6,
    importe_total: 1000,
    importe_neto: 800,
    importe_iva: 100,
    iva_detalle: [{ id: 5, base: 800, importe: 100 }],
  });
  assert.throws(() => construirDetalle(s, 1, { cuit: CUIT, condicionId: 5 }), /no cierran/);
});

test('los parámetros de ARCA se piden una vez y se guardan en disco (con ARCA caído se usa lo guardado)', async () => {
  const arca = crearArcaFalso();
  const cliente = new ClienteWsfe({
    url: 'x',
    cuit: CUIT,
    ticket: async () => ({ token: 't', sign: 's' }),
    llamar: arca.llamar,
  });
  const ruta = join(mkdtempSync(join(tmpdir(), 'param-')), 'parametros.json');
  let ahora = 1_000;
  const p1 = new ParametrosArca({ cliente, rutaCache: ruta, ahora: () => ahora });
  assert.equal(await p1.condicionId('consumidor_final', 'B'), 5);
  assert.equal(await p1.condicionId('consumidor_final', 'B'), 5);
  assert.equal(
    arca.estado.llamadas.filter((o) => o === 'FEParamGetCondicionIvaReceptor').length,
    1,
    'se pidió una sola vez',
  );
  // Otro arranque del sistema, con vigencia vencida y ARCA sin conexión: usa lo último que guardó.
  ahora += 3 * 24 * 3600_000;
  arca.estado.caido = true;
  const p2 = new ParametrosArca({ cliente, rutaCache: ruta, ahora: () => ahora });
  assert.equal(await p2.condicionId('consumidor_final', 'B'), 5);
  assert.equal(claseDeTipo(1), 'A');
  assert.equal(claseDeTipo(6), 'B');
  assert.equal(claseDeTipo(11), 'C');
});
