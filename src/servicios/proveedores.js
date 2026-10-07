import * as repo from '../repositorios/proveedores.js';
import * as repoCaja from '../repositorios/caja.js';
import { ErrorNegocio, noEncontrado, pinRequerido } from '../lib/errores.js';
import { cuitValido, limpiarCuit } from '../lib/cuit.js';
import { formatearPesos } from '../compartido/dinero.js';
import { fechaOperacion } from './mercaderia.js';

export function crearServicioProveedores(ctx) {
  const db = () => ctx.db;

  function normalizar(datos, actual = {}) {
    const d = { ...actual, ...datos };
    const razon = String(d.razon_social ?? '').trim();
    if (!razon) throw new ErrorNegocio('Escribí la razón social o el nombre del proveedor.');
    const cuit = d.cuit ? limpiarCuit(d.cuit) : '';
    if (cuit && !cuitValido(cuit)) throw new ErrorNegocio('El CUIT no es válido. Revisá los 11 números.');
    return {
      razon_social: razon.slice(0, 120),
      cuit: cuit || null,
      telefono: d.telefono ? String(d.telefono).trim().slice(0, 40) : null,
      rubro: d.rubro ? String(d.rubro).trim().slice(0, 60) : null,
      notas: d.notas ? String(d.notas).slice(0, 1000) : null,
      activo: d.activo === undefined ? 1 : d.activo ? 1 : 0,
    };
  }

  const listar = ({ soloActivos = false } = {}) => repo.listar(db(), soloActivos);

  function obtener(id) {
    const p = repo.obtener(db(), id);
    if (!p) throw noEncontrado('el proveedor');
    return p;
  }

  function crear(datos) {
    const id = Number(repo.insertar(db(), { ...normalizar(datos), creado_en: ctx.ahora() }));
    return obtener(id);
  }

  function actualizar(id, datos) {
    const actual = obtener(id);
    repo.actualizar(db(), id, normalizar(datos, actual));
    return obtener(id);
  }

  // ------------------------------------------------------------------- Compras

  function crearCompra(datos) {
    obtener(datos.proveedor_id);
    if (!Number.isInteger(datos.total) || datos.total <= 0)
      throw new ErrorNegocio('El total de la compra debe ser mayor a cero.');
    if (datos.ingreso_id != null) ctx.servicios.mercaderia.obtenerIngreso(datos.ingreso_id);
    const id = Number(
      repo.insertarCompra(db(), {
        proveedor_id: datos.proveedor_id,
        fecha: fechaOperacion(ctx, datos.fecha),
        numero_comprobante: datos.numero_comprobante
          ? String(datos.numero_comprobante).trim().slice(0, 40)
          : null,
        total: datos.total,
        detalle: datos.detalle ? String(datos.detalle).slice(0, 2000) : null,
        ingreso_id: datos.ingreso_id ?? null,
        creado_en: ctx.ahora(),
      }),
    );
    return repo.obtenerCompra(db(), id);
  }

  function eliminarCompra(id, { autorizado = false } = {}) {
    if (!autorizado) throw pinRequerido('Eliminar una compra necesita el PIN del dueño.');
    const compra = repo.obtenerCompra(db(), id);
    if (!compra) throw noEncontrado('la compra');
    if (repo.pagosDeCompra(db(), id) > 0)
      throw new ErrorNegocio('La compra tiene pagos registrados: primero eliminá los pagos.');
    repo.eliminarCompra(db(), id);
    ctx.servicios.auditoria.registrar('compra_eliminada', {
      entidad: 'compra',
      entidad_id: id,
      detalle: { total: formatearPesos(compra.total), proveedor: compra.proveedor },
    });
  }

  const listarCompras = (filtros = {}) => repo.listarCompras(db(), filtros);
  const obtenerCompra = (id) => {
    const c = repo.obtenerCompra(db(), id);
    if (!c) throw noEncontrado('la compra');
    return c;
  };

  // --------------------------------------------------------------------- Pagos

  /**
   * Registra un pago (total o parcial). Si es en efectivo y `desde_caja` es true (por defecto),
   * sale de la caja abierta como movimiento de "pago a proveedor".
   */
  function registrarPago(datos) {
    return db().transaction(() => {
      const proveedor = obtener(datos.proveedor_id);
      if (!Number.isInteger(datos.monto) || datos.monto <= 0)
        throw new ErrorNegocio('El monto del pago debe ser mayor a cero.');
      const medio = ctx.servicios.mediosPago.obtenerActivo(datos.medio_pago_id);
      if (datos.compra_id != null) {
        const compra = obtenerCompra(datos.compra_id);
        if (compra.proveedor_id !== proveedor.id)
          throw new ErrorNegocio('La compra elegida es de otro proveedor.');
        if (datos.monto > compra.saldo)
          throw new ErrorNegocio(
            `El pago supera lo que falta pagar de esa compra (${formatearPesos(compra.saldo)}).`,
          );
      }
      if (datos.monto > proveedor.saldo) {
        throw new ErrorNegocio(
          `El pago supera la deuda con ${proveedor.razon_social} (${formatearPesos(Math.max(proveedor.saldo, 0))}).`,
        );
      }
      let cajaMovimientoId = null;
      const desdeCaja = datos.desde_caja ?? true;
      if (medio.es_efectivo && desdeCaja) {
        cajaMovimientoId = ctx.servicios.caja.registrarMovimiento({
          tipo: 'pago_proveedor',
          medio_pago_id: medio.id,
          monto: -datos.monto,
          descripcion: `Pago a ${proveedor.razon_social}`,
          referencia_tipo: 'pago_proveedor',
        });
      }
      const id = Number(
        repo.insertarPago(db(), {
          proveedor_id: proveedor.id,
          compra_id: datos.compra_id ?? null,
          fecha: fechaOperacion(ctx, datos.fecha),
          monto: datos.monto,
          medio_pago_id: medio.id,
          caja_movimiento_id: cajaMovimientoId,
          notas: datos.notas ? String(datos.notas).slice(0, 500) : null,
          creado_en: ctx.ahora(),
        }),
      );
      if (cajaMovimientoId)
        db().prepare('UPDATE caja_movimientos SET referencia_id = ? WHERE id = ?').run(id, cajaMovimientoId);
      return repo.obtenerPago(db(), id);
    })();
  }

  /** Elimina un pago. Si salió de la caja, solo se puede si esa caja sigue abierta (se devuelve el dinero). */
  function eliminarPago(id, { autorizado = false } = {}) {
    if (!autorizado) throw pinRequerido('Eliminar un pago necesita el PIN del dueño.');
    return db().transaction(() => {
      const pago = repo.obtenerPago(db(), id);
      if (!pago) throw noEncontrado('el pago');
      if (pago.caja_movimiento_id) {
        const mov = repoCaja.obtenerMovimiento(db(), pago.caja_movimiento_id);
        const abierta = ctx.servicios.caja.abierta();
        if (!abierta || abierta.id !== mov.caja_id) {
          throw new ErrorNegocio('Este pago salió de una caja que ya se cerró: no se puede eliminar.');
        }
        ctx.servicios.caja.registrarMovimiento({
          tipo: 'pago_proveedor',
          medio_pago_id: mov.medio_pago_id,
          monto: -mov.monto,
          descripcion: `Pago a ${pago.proveedor} eliminado`,
          referencia_tipo: 'pago_proveedor',
          referencia_id: id,
        });
      }
      repo.eliminarPago(db(), id);
      ctx.servicios.auditoria.registrar('pago_proveedor_eliminado', {
        entidad: 'proveedor',
        entidad_id: pago.proveedor_id,
        detalle: { monto: formatearPesos(pago.monto), proveedor: pago.proveedor },
      });
    })();
  }

  const listarPagos = (filtros = {}) => repo.listarPagos(db(), filtros);

  /** Cuenta corriente: compras (debe) y pagos (haber) con saldo acumulado. */
  function cuentaCorriente(id) {
    const proveedor = obtener(id);
    const compras = repo.listarCompras(db(), { proveedor_id: id, limite: 100000 }).map((c) => ({
      fecha: c.fecha,
      tipo: 'compra',
      id: c.id,
      descripcion: `Compra${c.numero_comprobante ? ` ${c.numero_comprobante}` : ''}`,
      debe: c.total,
      haber: 0,
    }));
    const pagos = repo.listarPagos(db(), { proveedor_id: id, limite: 100000 }).map((p) => ({
      fecha: p.fecha,
      tipo: 'pago',
      id: p.id,
      descripcion: `Pago (${p.medio})${p.numero_comprobante ? ` – compra ${p.numero_comprobante}` : ''}`,
      debe: 0,
      haber: p.monto,
    }));
    const movimientos = [...compras, ...pagos].sort((a, b) =>
      a.fecha === b.fecha
        ? a.tipo === b.tipo
          ? a.id - b.id
          : a.tipo === 'compra'
            ? -1
            : 1
        : a.fecha < b.fecha
          ? -1
          : 1,
    );
    let saldo = 0;
    for (const m of movimientos) {
      saldo += m.debe - m.haber;
      m.saldo = saldo;
    }
    return { proveedor, movimientos, saldo };
  }

  /** Proveedores con deuda y compras pendientes de pago. */
  function deudas() {
    const proveedores = listar().filter((p) => p.saldo > 0);
    return {
      total: proveedores.reduce((s, p) => s + p.saldo, 0),
      proveedores,
      compras_pendientes: repo.listarCompras(db(), { pendientes: true, limite: 500 }),
    };
  }

  return {
    listar,
    obtener,
    crear,
    actualizar,
    crearCompra,
    eliminarCompra,
    listarCompras,
    obtenerCompra,
    registrarPago,
    eliminarPago,
    listarPagos,
    cuentaCorriente,
    deudas,
  };
}
