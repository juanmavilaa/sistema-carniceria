// Entorno de prueba: base nueva en una carpeta temporal, ARCA falso y un comercio ya configurado.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearContexto } from '../../src/contexto.js';
import { FacturadorArca } from '../../src/facturacion/FacturadorArca.js';
import { crearArcaFalso } from './arcaFalso.js';

export const CUIT_EMISOR = '20321812946';
export const CUIT_CLIENTE_RI = '30500010912'; // CUIT con dígito verificador válido
export const CUIT_CLIENTE_MONO = '20123456786';

export function crearEntorno({
  condicion = 'monotributo',
  modo = 'arca',
  ambiente = 'produccion',
  puntosVenta,
} = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'carniceria-test-'));
  const arca = crearArcaFalso({ puntosVenta });
  // Certificado y clave de mentira: solo para que el sistema los vea cargados (con el ARCA falso no se usan).
  mkdirSync(join(dataDir, 'cert'), { recursive: true });
  writeFileSync(
    join(dataDir, 'cert', 'certificado.crt'),
    '-----BEGIN CERTIFICATE-----\nPRUEBA\n-----END CERTIFICATE-----\n',
  );
  writeFileSync(
    join(dataDir, 'cert', 'clave.key'),
    '-----BEGIN PRIVATE KEY-----\nPRUEBA\n-----END PRIVATE KEY-----\n',
  );
  const ctx = crearContexto({
    dataDir,
    fabricaFacturador: (c) =>
      new FacturadorArca({
        cuit: c.cuit,
        puntoVenta: c.punto_venta,
        ambiente: c.ambiente,
        rutaCertificado: join(dataDir, 'cert', 'certificado.crt'),
        rutaClave: join(dataDir, 'cert', 'clave.key'),
        llamar: arca.llamar,
        ticket: async () => ({ token: 'token', sign: 'sign' }),
        esperaConsulta: 0,
      }),
  });
  const s = ctx.servicios;
  s.seguridad.establecerPin('4321');
  s.configuracion.guardar({
    facturacion: {
      modo,
      ambiente,
      condicion_fiscal: condicion,
      cuit: CUIT_EMISOR,
      razon_social: 'Silvio Emanuel Lopez',
      domicilio: 'DINAMARCA 845',
      ingresos_brutos: CUIT_EMISOR,
      inicio_actividades: '2026-07-01',
      punto_venta: 2,
      punto_venta_ri: 3,
      alicuota_iva: 0,
    },
  });
  s.caja.abrir({ fondo_inicial: 0 });
  const medios = s.mediosPago.listar({ soloActivos: true });
  const efectivo = medios.find((m) => m.es_efectivo);
  const postnet = medios.find((m) => !m.es_efectivo);

  const producto = (datos) => s.productos.crear({ unidad: 'kg', precio: 1_000_000, ...datos });
  /** Cobra una venta y espera a que termine la facturación automática. */
  const vender = async ({ items, pagos, receptor = null, descuento = null }) => {
    const r = await s.ventas.cobrar({ items, pagos, receptor, descuento });
    return { ...r, venta: s.ventas.obtener(r.venta_id) };
  };
  return { ctx, s, arca, efectivo, postnet, producto, vender, dataDir, cerrar: () => ctx.cerrar() };
}

/** Receptor de una Factura A. */
export const receptorA = (condicion = 'responsable_inscripto', cuit = CUIT_CLIENTE_RI) => ({
  tipo_doc: 'CUIT',
  nro_doc: cuit,
  nombre: 'Frigorífico Cliente SA',
  condicion_iva: condicion,
});
