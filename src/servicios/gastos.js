import { sql } from '../db/conexion.js';
import * as repoCaja from '../repositorios/caja.js';
import { ErrorNegocio, noEncontrado, pinRequerido } from '../lib/errores.js';
import { formatearPesos } from '../compartido/dinero.js';
import { fechaOperacion } from './mercaderia.js';
import { sumarDias } from '../lib/fechas.js';

const SELECT = `SELECT g.*, c.nombre AS categoria, mp.nombre AS medio FROM gastos g
  JOIN categorias c ON c.id = g.categoria_id JOIN medios_pago mp ON mp.id = g.medio_pago_id`;

export function crearServicioGastos(ctx) {
  const db = () => ctx.db;

  function obtener(id) {
    const g = sql(db(), `${SELECT} WHERE g.id = ?`).get(id);
    if (!g) throw noEncontrado('el gasto');
    return g;
  }

  /** Registra un gasto. Si es en efectivo y `desde_caja` (por defecto) sale de la caja abierta. */
  function crear(datos) {
    return db().transaction(() => {
      if (!Number.isInteger(datos.monto) || datos.monto <= 0)
        throw new ErrorNegocio('El monto del gasto debe ser mayor a cero.');
      const categoria = ctx.servicios.categorias.obtener(datos.categoria_id);
      if (!categoria || categoria.tipo !== 'gasto') throw new ErrorNegocio('Elegí una categoría de gasto.');
      const medio = ctx.servicios.mediosPago.obtenerActivo(datos.medio_pago_id);
      const nota = datos.nota ? String(datos.nota).trim().slice(0, 500) : null;
      let cajaMovimientoId = null;
      if (medio.es_efectivo && (datos.desde_caja ?? true)) {
        cajaMovimientoId = ctx.servicios.caja.registrarMovimiento({
          tipo: 'gasto',
          medio_pago_id: medio.id,
          monto: -datos.monto,
          descripcion: `Gasto: ${categoria.nombre}${nota ? ` – ${nota}` : ''}`,
          referencia_tipo: 'gasto',
        });
      }
      const id = Number(
        sql(
          db(),
          `INSERT INTO gastos (fecha, categoria_id, monto, medio_pago_id, nota, caja_movimiento_id, creado_en)
           VALUES (@fecha, @categoria_id, @monto, @medio_pago_id, @nota, @caja_movimiento_id, @creado_en)`,
        ).run({
          fecha: fechaOperacion(ctx, datos.fecha),
          categoria_id: categoria.id,
          monto: datos.monto,
          medio_pago_id: medio.id,
          nota,
          caja_movimiento_id: cajaMovimientoId,
          creado_en: ctx.ahora(),
        }).lastInsertRowid,
      );
      if (cajaMovimientoId)
        db().prepare('UPDATE caja_movimientos SET referencia_id = ? WHERE id = ?').run(id, cajaMovimientoId);
      return obtener(id);
    })();
  }

  function listar({ desde, hasta, categoria_id, limite = 500 } = {}) {
    const d = desde ?? sumarDias(ctx.hoy(), -31);
    const h = sumarDias(hasta ?? ctx.hoy(), 1);
    return db()
      .prepare(
        `${SELECT} WHERE g.fecha >= @d AND g.fecha < @h ${categoria_id ? 'AND g.categoria_id = @categoria_id' : ''} ORDER BY g.fecha DESC, g.id DESC LIMIT @limite`,
      )
      .all({ d, h, categoria_id, limite });
  }

  /** Elimina un gasto (con PIN). Si salió de la caja, esa caja debe seguir abierta y se devuelve el dinero. */
  function eliminar(id, { autorizado = false } = {}) {
    if (!autorizado) throw pinRequerido('Eliminar un gasto necesita el PIN del dueño.');
    return db().transaction(() => {
      const gasto = obtener(id);
      if (gasto.caja_movimiento_id) {
        const mov = repoCaja.obtenerMovimiento(db(), gasto.caja_movimiento_id);
        const abierta = ctx.servicios.caja.abierta();
        if (!abierta || abierta.id !== mov.caja_id)
          throw new ErrorNegocio('Este gasto salió de una caja que ya se cerró: no se puede eliminar.');
        ctx.servicios.caja.registrarMovimiento({
          tipo: 'gasto',
          medio_pago_id: mov.medio_pago_id,
          monto: -mov.monto,
          descripcion: `Gasto eliminado: ${gasto.categoria}`,
          referencia_tipo: 'gasto',
          referencia_id: id,
        });
      }
      sql(db(), 'DELETE FROM gastos WHERE id = ?').run(id);
      ctx.servicios.auditoria.registrar('gasto_eliminado', {
        entidad: 'gasto',
        entidad_id: id,
        detalle: { monto: formatearPesos(gasto.monto), categoria: gasto.categoria },
      });
    })();
  }

  return { crear, listar, obtener, eliminar };
}
