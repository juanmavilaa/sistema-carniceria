// Deja cargado el punto de venta de Responsable Inscripto y comprueba contra ARCA (SOLO LECTURA) que está habilitado
// para Factura A/B y Nota de crédito A/B. NO activa el modo RI: eso se hace desde Configuración › Facturación.
//
// Uso:  runtime\node.exe scripts\preparar-ri.js [puntoVenta] [fechaDesde]
//       (por defecto: punto de venta 3, desde 2026-12-01)
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearContexto } from '../src/contexto.js';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const puntoVenta = Number(process.argv[2] ?? 3);
const desde = process.argv[3] ?? '2026-12-01';
const ctx = crearContexto({ dataDir: join(raiz, process.env.DATA_DIR ?? 'data') });
try {
  ctx.servicios.configuracion.guardar({ facturacion: { punto_venta_ri: puntoVenta, ri_desde: desde } });
  const c = ctx.servicios.configuracion.obtener('facturacion');
  console.log(
    `Configurado: PV Responsable Inscripto ${c.punto_venta_ri}, desde ${c.ri_desde}. Condición actual: ${c.condicion_fiscal}.`,
  );
  const v = await ctx.servicios.facturacion.verificarActivacion();
  for (const i of v.items)
    console.log(`${i.ok ? 'OK    ' : i.bloqueante ? 'FALTA ' : 'AVISO '} ${i.titulo}: ${i.detalle}`);
  console.log(
    v.listo
      ? '\nTodo listo para activar desde la pantalla.'
      : '\nHay pasos pendientes antes de poder activar.',
  );
} finally {
  ctx.cerrar();
}
