// Prueba contra la HOMOLOGACIÓN real de ARCA (nunca producción). Se ejecuta con:  npm run test:homologacion
// Necesita un certificado y una clave de HOMOLOGACIÓN: ARCA_HOMO_CERT, ARCA_HOMO_KEY, ARCA_HOMO_CUIT, ARCA_HOMO_PV
// (y opcionalmente ARCA_HOMO_CUIT_RECEPTOR para la Factura A; por defecto el mismo CUIT).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FacturadorArca } from '../../src/facturacion/FacturadorArca.js';
import { AMBIENTES, obtenerTicket } from '../../src/facturacion/arca/wsaa.js';
import { ClienteWsfe } from '../../src/facturacion/arca/wsfe.js';
import { calcularComprobante } from '../../src/facturacion/iva.js';

const { ARCA_HOMO_CERT: cert, ARCA_HOMO_KEY: clave, ARCA_HOMO_CUIT: cuit, ARCA_HOMO_PV: pv } = process.env;
const faltan = !(cert && clave && cuit && pv);

test(
  'homologación: emite Factura B, Factura A, NC B y NC A y las consulta con FECompConsultar',
  {
    skip: faltan
      ? 'omitido: faltan credenciales de homologación (ARCA_HOMO_CERT, ARCA_HOMO_KEY, ARCA_HOMO_CUIT, ARCA_HOMO_PV)'
      : false,
  },
  async () => {
    const puntoVenta = Number(pv);
    const fac = new FacturadorArca({
      cuit,
      puntoVenta,
      ambiente: 'homologacion',
      rutaCertificado: cert,
      rutaClave: clave,
    });
    const cliente = new ClienteWsfe({
      url: AMBIENTES.homologacion.wsfe,
      cuit,
      ticket: () =>
        obtenerTicket({
          ambiente: 'homologacion',
          rutaCertificado: cert,
          rutaClave: clave,
          rutaCache: `${cert}.ta-homologacion.json`,
        }),
    });
    const fecha = new Date().toISOString().slice(0, 10);
    const items = [
      {
        descripcion: 'Bondiola',
        cantidad: 1000,
        unidad: 'kg',
        precio_unitario: 1_000_000,
        importe: 1_000_000,
        alicuota_id: 4,
        producto_id: 1,
      },
    ];
    const importes = calcularComprobante({ items, montoFacturar: 1_000_000 });
    const base = { punto_venta: puntoVenta, fecha, concepto: 1, ...importes };
    const receptorA = {
      tipo_doc: 'CUIT',
      nro_doc: process.env.ARCA_HOMO_CUIT_RECEPTOR ?? cuit,
      condicion_iva: 'responsable_inscripto',
    };

    const emitidas = {};
    emitidas.B = await fac.emitirComprobante({
      ...base,
      tipo_comprobante: 6,
      receptor: { tipo_doc: 'CF', condicion_iva: 'consumidor_final' },
    });
    emitidas.A = await fac.emitirComprobante({ ...base, tipo_comprobante: 1, receptor: receptorA });
    emitidas.NCB = await fac.emitirNotaCredito({
      ...base,
      tipo_comprobante: 8,
      receptor: { tipo_doc: 'CF', condicion_iva: 'consumidor_final' },
      comprobante_asociado: {
        tipo_comprobante: 6,
        punto_venta: puntoVenta,
        numero: emitidas.B.numero,
        fecha,
      },
    });
    emitidas.NCA = await fac.emitirNotaCredito({
      ...base,
      tipo_comprobante: 3,
      receptor: receptorA,
      comprobante_asociado: {
        tipo_comprobante: 1,
        punto_venta: puntoVenta,
        numero: emitidas.A.numero,
        fecha,
      },
    });
    for (const [tipo, clave2] of [
      [6, 'B'],
      [1, 'A'],
      [8, 'NCB'],
      [3, 'NCA'],
    ]) {
      const e = emitidas[clave2];
      assert.ok(e.cae, `${clave2} sin CAE`);
      const real = await cliente.consultar(puntoVenta, tipo, e.numero);
      assert.equal(real?.resultado, 'A', `${clave2}: ARCA no lo tiene como autorizado`);
      assert.equal(real.cae, e.cae);
      assert.equal(Math.round(real.importeTotal * 100), 1_000_000);
    }
  },
);
