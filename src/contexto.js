import { join } from 'node:path';
import { abrirBase } from './db/conexion.js';
import { aFechaLocal, aTextoLocal } from './lib/fechas.js';
import { crearServicioConfiguracion } from './servicios/configuracion.js';
import { crearServicioAuditoria } from './servicios/auditoria.js';
import { crearServicioSeguridad } from './servicios/seguridad.js';
import { crearServicioAnulacion } from './servicios/anulacion.js';
import { crearServicioCategorias } from './servicios/categorias.js';
import { crearServicioMediosPago } from './servicios/mediosPago.js';
import { crearServicioProductos } from './servicios/productos.js';
import { crearServicioStock } from './servicios/stock.js';
import { crearServicioCaja } from './servicios/caja.js';
import { crearServicioVentas } from './servicios/ventas.js';
import { crearServicioClientes } from './servicios/clientes.js';
import { crearServicioFiscal } from './servicios/fiscal.js';
import { crearServicioFacturacion } from './servicios/facturacion.js';
import { crearServicioMercaderia } from './servicios/mercaderia.js';
import { crearServicioProveedores } from './servicios/proveedores.js';
import { crearServicioGastos } from './servicios/gastos.js';
import { crearServicioBalance } from './servicios/balance.js';
import { crearServicioRespaldos } from './servicios/respaldos.js';
import { crearServicioAsistente } from './servicios/asistente.js';
import { crearServicioBalanza } from './servicios/balanza.js';

/**
 * Crea el contexto de la aplicación: conexión a la base, reloj y servicios.
 * `ctx.db` puede reemplazarse (al restaurar un respaldo): los servicios siempre lo leen del contexto.
 * @param {{ dataDir: string, rutaBase?: string, reloj?: () => Date, logger?: object, fabricaFacturador?: Function }} opciones
 */
export function crearContexto({ dataDir, rutaBase, reloj, logger, fabricaFacturador } = {}) {
  const ctx = {
    dataDir,
    rutaBase: rutaBase ?? join(dataDir, 'carniceria.db'),
    reloj: reloj ?? (() => new Date()),
    logger: logger ?? null,
    fabricaFacturador: fabricaFacturador ?? null,
  };
  ctx.db = abrirBase(ctx.rutaBase);
  ctx.ahora = () => aTextoLocal(ctx.reloj());
  ctx.hoy = () => aFechaLocal(ctx.reloj());
  ctx.servicios = {};
  const s = ctx.servicios;
  s.configuracion = crearServicioConfiguracion(ctx);
  s.auditoria = crearServicioAuditoria(ctx);
  s.seguridad = crearServicioSeguridad(ctx);
  s.anulacion = crearServicioAnulacion(ctx);
  s.categorias = crearServicioCategorias(ctx);
  s.mediosPago = crearServicioMediosPago(ctx);
  s.productos = crearServicioProductos(ctx);
  s.stock = crearServicioStock(ctx);
  s.caja = crearServicioCaja(ctx);
  s.ventas = crearServicioVentas(ctx);
  s.clientes = crearServicioClientes(ctx);
  s.facturacion = crearServicioFacturacion(ctx);
  s.fiscal = crearServicioFiscal(ctx);
  s.mercaderia = crearServicioMercaderia(ctx);
  s.proveedores = crearServicioProveedores(ctx);
  s.gastos = crearServicioGastos(ctx);
  s.balance = crearServicioBalance(ctx);
  s.respaldos = crearServicioRespaldos(ctx);
  s.asistente = crearServicioAsistente(ctx);
  s.balanza = crearServicioBalanza(ctx);
  /** Mantenimiento liviano de SQLite: actualiza estadísticas para que las consultas sigan siendo rápidas. */
  ctx.optimizar = () => {
    if (ctx.db.open) ctx.db.pragma('optimize');
  };
  ctx.cerrar = () => {
    if (!ctx.db.open) return;
    ctx.optimizar();
    ctx.db.close();
  };
  return ctx;
}
