// Tickets de Factura A, B y notas de crédito: se arman con datos fiscales reales del comercio, se verifica cada campo
// obligatorio y cada leyenda, se decodifica el QR y los ejemplos se guardan en ./pruebas_salida/.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearEntorno, receptorA, CUIT_CLIENTE_MONO } from '../ayudas/entorno.js';
import {
  LEYENDA_LEY_27618,
  modeloComprobante,
  textoComprobante,
  TITULO_TRANSPARENCIA,
} from '../../public/js/ticketModelo.js';
import { formatearPesos } from '../../src/compartido/dinero.js';

const salida = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'pruebas_salida');
mkdirSync(salida, { recursive: true });
const ejemplos = [];

const cantidad = (n, unidad) =>
  unidad === 'kg' ? `${(n / 1000).toFixed(3).replace('.', ',')} kg` : `${n} u.`;
const ACTIVAR = 'ACTIVAR RESPONSABLE INSCRIPTO';

async function preparar() {
  const e = crearEntorno({ condicion: 'monotributo' });
  const bondiola = e.producto({ nombre: 'BONDIOLA', precio: 1_000_000 });
  const carbon = e.producto({ nombre: 'CARBON', unidad: 'unidad', precio: 500_000 });
  e.s.productos.confirmarIvaCategoria(null, 4);
  await e.s.facturacion.activarRI({ confirmacion: ACTIVAR });
  e.s.productos.actualizar(carbon.id, { alicuota_iva: 5, iva_confirmado: true }, { autorizado: true }); // el carbón al 21 %
  const conf = e.s.configuracion.obtenerTodo();
  const pagar = (m) => [{ medio_pago_id: e.postnet.id, monto: m }];
  const modelo = (venta, c) =>
    modeloComprobante({ venta, comprobante: c, conf, pesos: formatearPesos, cantidad });
  return { e, bondiola, carbon, conf, pagar, modelo };
}

function decodificarQr(url) {
  assert.ok(url.startsWith('https://www.afip.gob.ar/fe/qr/?p='), 'el QR apunta al verificador de ARCA');
  const base64 = decodeURIComponent(url.split('?p=')[1]);
  return JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));
}

function guardar(nombre, modelo) {
  const texto = textoComprobante(modelo, 44);
  writeFileSync(join(salida, `${nombre}.txt`), `${texto}\n`, 'utf8');
  ejemplos.push({ nombre, texto });
  return texto;
}

after(() => {
  const html = `<!doctype html><meta charset="utf-8"><title>Ejemplos de comprobantes</title><style>body{font:14px system-ui;margin:24px;background:#eee}pre{background:#fff;padding:14px;width:44ch;display:inline-block;vertical-align:top;margin:8px;box-shadow:0 1px 4px #0003}</style><h1>Ejemplos de comprobantes (datos de prueba)</h1>${ejemplos
    .map((x) => `<h3>${x.nombre}</h3><pre>${x.texto.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`)
    .join('')}`;
  writeFileSync(join(salida, 'ejemplos.html'), html, 'utf8');
});

function verificarCamposObligatorios(m, comprobante, letra) {
  const emisor = m.emisor.join('\n');
  assert.match(emisor, /Silvio Emanuel Lopez/);
  assert.match(emisor, /CUIT 20-32181294-6/);
  assert.match(emisor, /DINAMARCA 845/);
  assert.match(emisor, /Ing\. Brutos/);
  assert.match(emisor, /Inicio de actividades 01\/07\/2026/);
  assert.match(emisor, /IVA Responsable Inscripto/);
  assert.match(m.titulo, new RegExp(`${letra}$`));
  assert.match(m.codigo, /^Cód\. 00[1368]$/);
  assert.equal(m.puntoVenta, '00003', 'punto de venta de 5 dígitos');
  assert.match(m.numero, /^\d{8}$/, 'número de 8 dígitos');
  assert.match(m.fecha, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.ok(m.cae && /^\d{14}$/.test(m.cae), 'CAE de 14 dígitos');
  assert.match(m.vencimientoCae, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.ok(m.qr, 'lleva QR');
  // QR (RG 4892): el contenido coincide con el comprobante
  const qr = decodificarQr(m.qr);
  assert.equal(qr.ver, 1);
  assert.equal(qr.cuit, 20321812946);
  assert.equal(qr.ptoVta, comprobante.punto_venta);
  assert.equal(qr.tipoCmp, comprobante.tipo_comprobante);
  assert.equal(qr.nroCmp, comprobante.numero);
  assert.equal(qr.importe, comprobante.importe_total / 100);
  assert.equal(qr.moneda, 'PES');
  assert.equal(qr.ctz, 1);
  assert.equal(qr.tipoCodAut, 'E');
  assert.equal(String(qr.codAut), comprobante.cae);
  assert.equal(qr.fecha, comprobante.fecha_emision);
  return qr;
}

test('Factura A a Responsable Inscripto: precios sin IVA, IVA discriminado, datos del cliente', async () => {
  const { e, bondiola, carbon, conf, pagar, modelo } = await preparar();
  const v = await e.vender({
    items: [
      { producto_id: bondiola.id, cantidad: 1250 },
      { producto_id: carbon.id, cantidad: 2 },
    ],
    pagos: pagar(2_250_000),
    receptor: receptorA(),
  });
  const c = v.venta.comprobantes.find((x) => x.clase === 'factura');
  const m = modelo(v.venta, c);
  const qr = verificarCamposObligatorios(m, c, 'A');
  assert.equal(qr.tipoDocRec, 80);
  assert.equal(String(qr.nroDocRec), '30500010912');
  const texto = guardar('factura-A-responsable-inscripto', m);
  assert.match(texto, /Frigorífico Cliente SA/);
  assert.match(texto, /CUIT 30-50001091-2/);
  assert.match(texto, /Condición IVA: IVA Responsable Inscripto/);
  assert.match(texto, /Importe neto gravado/);
  assert.match(texto, /IVA 10,5 %/);
  assert.match(texto, /IVA 21 %/);
  assert.match(texto, /TOTAL\s+\$ 22\.500,00/);
  // precios unitarios SIN IVA: bondiola $ 10.000/kg con 10,5 % -> $ 9.049,77
  assert.match(texto, /1,250 kg x \$ 9\.049,77/);
  assert.ok(
    !m.leyendas.includes(LEYENDA_LEY_27618),
    'a un inscripto no se le pone la leyenda de la Ley 27.618',
  );
  assert.equal(m.transparencia, null, 'la A no lleva el bloque de la Ley 27.743');
  assert.ok(conf.facturacion.condicion_fiscal === 'responsable_inscripto');
  e.cerrar();
});

test('Factura A a Monotributista: lleva la leyenda de la Ley 27.618', async () => {
  const { e, bondiola, pagar, modelo } = await preparar();
  const v = await e.vender({
    items: [{ producto_id: bondiola.id, cantidad: 1000 }],
    pagos: pagar(1_000_000),
    receptor: receptorA('monotributo', CUIT_CLIENTE_MONO),
  });
  const c = v.venta.comprobantes.find((x) => x.clase === 'factura');
  const m = modelo(v.venta, c);
  verificarCamposObligatorios(m, c, 'A');
  assert.ok(m.leyendas.includes(LEYENDA_LEY_27618));
  assert.match(guardar('factura-A-monotributista', m), /Ley Nº 27\.618/);
  assert.match(m.receptor.join('\n'), /Responsable Monotributo/);
  e.cerrar();
});

test('Factura B a consumidor final: "A CONSUMIDOR FINAL", precios finales y bloque de la Ley 27.743', async () => {
  const { e, bondiola, carbon, pagar, modelo } = await preparar();
  const v = await e.vender({
    items: [
      { producto_id: bondiola.id, cantidad: 1250 },
      { producto_id: carbon.id, cantidad: 2 },
    ],
    pagos: pagar(2_250_000),
  });
  const c = v.venta.comprobantes.find((x) => x.clase === 'factura');
  const m = modelo(v.venta, c);
  const qr = verificarCamposObligatorios(m, c, 'B');
  assert.equal(qr.tipoDocRec, 99);
  assert.equal(qr.nroDocRec, 0);
  const texto = guardar('factura-B-consumidor-final', m);
  assert.match(texto, /A CONSUMIDOR FINAL/);
  assert.match(texto, /1,250 kg x \$ 10\.000,00/, 'precios finales, con IVA incluido');
  assert.match(texto, new RegExp(TITULO_TRANSPARENCIA.replace(/[()]/g, '\\$&')));
  assert.match(texto, /IVA Contenido\s+\$ /);
  assert.match(texto, /Otros Impuestos Nacionales Indirectos\s+\$ 0,00/);
  assert.ok(!texto.includes('Importe neto gravado'), 'la B no discrimina el IVA en el cuerpo');
  const ivaContenido = c.importe_iva;
  assert.ok(ivaContenido > 0 && texto.includes(formatearPesos(ivaContenido)));
  assert.equal(m.leyendas.length, 0);
  e.cerrar();
});

test('Notas de crédito A y B: comprobante asociado, mismo formato y totales', async () => {
  const { e, bondiola, pagar, modelo } = await preparar();
  const a = await e.vender({
    items: [{ producto_id: bondiola.id, cantidad: 1000 }],
    pagos: pagar(1_000_000),
    receptor: receptorA(),
  });
  const b = await e.vender({
    items: [{ producto_id: bondiola.id, cantidad: 1000 }],
    pagos: pagar(1_000_000),
  });
  for (const [v, letra, nombre] of [
    [a, 'A', 'nota-credito-A'],
    [b, 'B', 'nota-credito-B'],
  ]) {
    await e.s.ventas.anular(v.venta_id, { motivo: 'prueba', codigo: '7798162838854' });
    const venta = e.s.ventas.obtener(v.venta_id);
    const nota = venta.comprobantes.find((x) => x.clase === 'nota_credito');
    const m = modelo(venta, nota);
    verificarCamposObligatorios(m, nota, letra);
    assert.match(m.titulo, /NOTA DE CRÉDITO/);
    assert.match(m.asociado, new RegExp(`Factura ${letra} 00003-\\d{8}`));
    const texto = guardar(nombre, m);
    assert.match(texto, /TOTAL\s+\$ 10\.000,00/);
  }
  e.cerrar();
});

test('Factura C histórica: sigue igual (emisor Monotributista) aunque el comercio ya sea Responsable Inscripto', async () => {
  const e = crearEntorno({ condicion: 'monotributo' });
  const p = e.producto({ nombre: 'BONDIOLA' });
  const v = await e.vender({
    items: [{ producto_id: p.id, cantidad: 1000 }],
    pagos: [{ medio_pago_id: e.postnet.id, monto: 1_000_000 }],
  });
  await e.s.facturacion.activarRI({ confirmacion: ACTIVAR });
  const venta = e.s.ventas.obtener(v.venta_id);
  const c = venta.comprobantes.find((x) => x.clase === 'factura');
  assert.equal(c.letra, 'C');
  assert.equal(c.punto_venta, 2);
  assert.equal(c.estado, 'autorizado');
  const m = modeloComprobante({
    venta,
    comprobante: c,
    conf: e.s.configuracion.obtenerTodo(),
    pesos: formatearPesos,
    cantidad,
  });
  assert.match(
    m.emisor.join('\n'),
    /Responsable Monotributo/,
    'el emisor de esa factura sigue siendo Monotributo',
  );
  assert.ok(!m.emisor.join('\n').includes('IVA Responsable Inscripto'));
  e.cerrar();
});
