import * as repo from '../repositorios/balance.js';
import { ErrorNegocio } from '../lib/errores.js';
import { esFechaValida, inicioSemana, sumarDias } from '../lib/fechas.js';

const variacion = (actual, anterior) =>
  anterior ? Math.round(((actual - anterior) * 10000) / Math.abs(anterior)) : null;

/**
 * Balance del negocio.
 * - resultado_neto = ventas − compras − gastos (criterio de lo devengado: compras a la fecha de la factura).
 * - flujo_caja = ventas − pagos a proveedores − gastos (lo que efectivamente salió de la plata).
 */
export function crearServicioBalance(ctx) {
  const db = () => ctx.db;

  function validarRango(desde, hasta) {
    if (!esFechaValida(desde) || !esFechaValida(hasta))
      throw new ErrorNegocio('Las fechas del balance no son válidas.');
    if (hasta < desde) throw new ErrorNegocio('La fecha final no puede ser anterior a la inicial.');
    if (sumarDias(desde, 400) < hasta) throw new ErrorNegocio('El rango máximo es de 400 días.');
  }

  function totales(desde, hasta) {
    const fin = sumarDias(hasta, 1);
    const v = repo.ventas(db(), desde, fin);
    const c = repo.compras(db(), desde, fin);
    const p = repo.pagosProveedores(db(), desde, fin);
    const g = repo.gastos(db(), desde, fin);
    return {
      ventas: v.total,
      cantidad_ventas: v.cantidad,
      ticket_promedio: v.cantidad ? Math.round(v.total / v.cantidad) : 0,
      descuentos: v.descuentos,
      compras: c.total,
      pagos_proveedores: p.total,
      gastos: g.total,
      resultado_neto: v.total - c.total - g.total,
      flujo_caja: v.total - p.total - g.total,
      kg_vendidos: repo.kgVendidos(db(), desde, fin),
    };
  }

  /** Balance completo de un rango de fechas (inclusive). */
  function rango(desde, hasta, { conDetalle = true } = {}) {
    validarRango(desde, hasta);
    const fin = sumarDias(hasta, 1);
    const t = totales(desde, hasta);
    if (!conDetalle) return { desde, hasta, totales: t };
    const ventasDia = new Map(repo.ventasPorDia(db(), desde, fin).map((d) => [d.dia, d]));
    const gastosDia = new Map(repo.gastosPorDia(db(), desde, fin).map((d) => [d.dia, d.total]));
    const dias = [];
    for (let d = desde; d <= hasta; d = sumarDias(d, 1)) {
      dias.push({
        dia: d,
        ventas: ventasDia.get(d)?.total ?? 0,
        cantidad: ventasDia.get(d)?.cantidad ?? 0,
        gastos: gastosDia.get(d) ?? 0,
      });
    }
    const costo = repo.costoVendido(db(), desde, fin);
    return {
      desde,
      hasta,
      totales: t,
      // Comprobantes emitidos en el período: neto / IVA / total por tipo (las notas de crédito restan).
      fiscal: ctx.servicios.fiscal.resumen(` 00:00:00`, ` 00:00:00`),
      por_medio: repo.ventasPorMedio(db(), desde, fin),
      por_dia: dias,
      por_hora: repo.ventasPorHora(db(), desde, fin),
      por_categoria: repo.ventasPorCategoria(db(), desde, fin),
      gastos_por_categoria: repo.gastosPorCategoria(db(), desde, fin),
      ranking: repo.ranking(db(), desde, fin, 20),
      anuladas: repo.anuladas(db(), desde, fin),
      margen_estimado: {
        importe_con_costo: costo.importe,
        costo: costo.costo,
        ganancia_bruta: costo.importe - costo.costo,
      },
    };
  }

  const dia = (fecha) => rango(fecha, fecha);

  /** Semana que contiene la fecha (según día de inicio configurado), comparada con la anterior. */
  function semana(fecha) {
    if (!esFechaValida(fecha)) throw new ErrorNegocio('La fecha no es válida.');
    const inicio = inicioSemana(fecha, ctx.servicios.configuracion.obtener('semana_inicio'));
    const fin = sumarDias(inicio, 6);
    const actual = rango(inicio, fin);
    const anterior = rango(sumarDias(inicio, -7), sumarDias(inicio, -1), { conDetalle: false });
    const comparacion = {};
    for (const k of [
      'ventas',
      'cantidad_ventas',
      'ticket_promedio',
      'compras',
      'gastos',
      'resultado_neto',
      'kg_vendidos',
    ]) {
      comparacion[k] = {
        anterior: anterior.totales[k],
        variacion: variacion(actual.totales[k], anterior.totales[k]),
      };
    }
    return { ...actual, semana_anterior: anterior, comparacion };
  }

  return { rango, dia, semana, totales };
}
