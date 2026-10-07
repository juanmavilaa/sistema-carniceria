import * as repoProductos from '../repositorios/productos.js';
import * as repo from '../repositorios/stock.js';
import { ErrorNegocio, noEncontrado } from '../lib/errores.js';
import { formatearCantidad } from '../compartido/dinero.js';

export const TIPOS_MOVIMIENTO = ['venta', 'ingreso', 'ajuste', 'merma', 'anulacion'];

export function crearServicioStock(ctx) {
  /**
   * Aplica un movimiento de stock. Debe llamarse dentro de una transacción del llamador.
   * cantidad con signo (negativa para salidas). Devuelve { stock_resultante, negativo }.
   */
  function aplicarMovimiento(
    productoId,
    tipo,
    cantidad,
    { motivo = null, referencia_tipo = null, referencia_id = null } = {},
  ) {
    if (!TIPOS_MOVIMIENTO.includes(tipo)) throw new ErrorNegocio('Tipo de movimiento de stock inválido.');
    if (!Number.isInteger(cantidad) || cantidad === 0)
      throw new ErrorNegocio('La cantidad del movimiento no es válida.');
    const stock = repoProductos.sumarStock(ctx.db, productoId, cantidad);
    if (stock === undefined) throw noEncontrado('el producto');
    repo.insertarMovimiento(ctx.db, {
      producto_id: productoId,
      fecha: ctx.ahora(),
      tipo,
      cantidad,
      stock_resultante: stock,
      motivo,
      referencia_tipo,
      referencia_id,
    });
    return { stock_resultante: stock, negativo: stock < 0 };
  }

  /**
   * Ajuste manual o merma (requiere PIN, lo verifica la ruta).
   * datos: { tipo: 'ajuste'|'merma', cantidad?: number (con signo), stock_real?: number, motivo }
   * Para 'ajuste' se puede indicar el stock real contado (stock_real) y se calcula la diferencia.
   * Para 'merma' la cantidad es lo que se pierde (positiva) y se descuenta.
   */
  function ajustar(productoId, datos) {
    const motivo = String(datos.motivo ?? '').trim();
    if (!motivo) throw new ErrorNegocio('Escribí el motivo del ajuste.');
    return ctx.db.transaction(() => {
      const producto = repoProductos.obtener(ctx.db, productoId);
      if (!producto) throw noEncontrado('el producto');
      let cantidad;
      if (datos.tipo === 'merma') {
        if (!Number.isInteger(datos.cantidad) || datos.cantidad <= 0)
          throw new ErrorNegocio('Indicá cuánto se perdió.');
        cantidad = -datos.cantidad;
      } else if (datos.tipo === 'ajuste') {
        if (Number.isInteger(datos.stock_real)) cantidad = datos.stock_real - producto.stock_actual;
        else if (Number.isInteger(datos.cantidad)) cantidad = datos.cantidad;
        else throw new ErrorNegocio('Indicá el stock real o la cantidad a ajustar.');
        if (cantidad === 0) throw new ErrorNegocio('El stock ya tiene ese valor: no hay nada que ajustar.');
      } else {
        throw new ErrorNegocio('El tipo de ajuste debe ser "ajuste" o "merma".');
      }
      const r = aplicarMovimiento(productoId, datos.tipo, cantidad, { motivo });
      ctx.servicios.auditoria.registrar(datos.tipo === 'merma' ? 'stock_merma' : 'stock_ajuste', {
        entidad: 'producto',
        entidad_id: productoId,
        detalle: {
          producto: producto.nombre,
          cantidad: formatearCantidad(cantidad, producto.unidad),
          motivo,
          stock_anterior: producto.stock_actual,
          stock_nuevo: r.stock_resultante,
        },
      });
      return { ...repoProductos.obtener(ctx.db, productoId), aviso_negativo: r.negativo };
    })();
  }

  /** Stock de todos los productos activos, con marca de bajo y negativo. */
  function listado({ texto, categoria_id, solo_alertas } = {}) {
    return repoProductos
      .listar(ctx.db, { texto, categoria_id, activo: true, stock_bajo: solo_alertas })
      .map((p) => ({ ...p, bajo: p.stock_actual <= p.stock_minimo, negativo: p.stock_actual < 0 }));
  }

  function alertas() {
    const productos = listado({ solo_alertas: true });
    return {
      cantidad: productos.length,
      negativos: productos.filter((p) => p.negativo).length,
      productos: productos.slice(0, 50),
    };
  }

  function movimientos(productoId) {
    const producto = repoProductos.obtener(ctx.db, productoId);
    if (!producto) throw noEncontrado('el producto');
    return { producto, movimientos: repo.movimientosDeProducto(ctx.db, productoId) };
  }

  /** Verificación de integridad: el stock actual coincide con la suma de movimientos. */
  function verificarIntegridad() {
    const diferencias = ctx.db
      .prepare(
        `SELECT p.id, p.nombre, p.stock_actual, COALESCE(SUM(m.cantidad), 0) AS suma
         FROM productos p LEFT JOIN movimientos_stock m ON m.producto_id = p.id
         GROUP BY p.id HAVING p.stock_actual <> suma`,
      )
      .all();
    return { ok: diferencias.length === 0, diferencias };
  }

  return { aplicarMovimiento, ajustar, listado, alertas, movimientos, verificarIntegridad };
}
