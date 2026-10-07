// Estado compartido de la aplicación (configuración, medios de pago, categorías, caja).
import { get } from './api.js';

export const estado = {
  configuracion: null,
  medios: [],
  categoriasProducto: [],
  categoriasGasto: [],
  caja: null,
  hoy: null,
  asistenteCompletado: false,
};

const oyentes = new Set();
export function alCambiarEstado(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

export async function recargarEstado() {
  const r = await get('/inicio');
  estado.configuracion = r.configuracion;
  estado.medios = r.medios_pago;
  estado.categoriasProducto = r.categorias_producto;
  estado.categoriasGasto = r.categorias_gasto;
  estado.caja = r.caja;
  estado.hoy = r.hoy;
  estado.asistenteCompletado = r.asistente_completado;
  for (const fn of oyentes) fn(estado);
  return estado;
}

export const mediosActivos = () => estado.medios.filter((m) => m.activo);
export const medioEfectivo = () => estado.medios.find((m) => m.es_efectivo);
