import * as repo from '../repositorios/caja.js';
import { ErrorNegocio, noEncontrado } from '../lib/errores.js';
import { formatearPesos } from '../compartido/dinero.js';

export function crearServicioCaja(ctx) {
  const db = () => ctx.db;

  const abierta = () => repo.abierta(db()) ?? null;

  function exigirAbierta() {
    const caja = abierta();
    if (!caja) {
      throw new ErrorNegocio('La caja está cerrada. Abrila para poder operar.', {
        codigo: 'CAJA_CERRADA',
        estado: 409,
      });
    }
    return caja;
  }

  /** Registra un movimiento en la caja abierta (dentro de la transacción del llamador). Devuelve su id. */
  function registrarMovimiento({
    tipo,
    medio_pago_id,
    monto,
    descripcion = null,
    referencia_tipo = null,
    referencia_id = null,
  }) {
    const caja = exigirAbierta();
    return Number(
      repo.insertarMovimiento(db(), {
        caja_id: caja.id,
        fecha: ctx.ahora(),
        tipo,
        medio_pago_id,
        monto,
        descripcion,
        referencia_tipo,
        referencia_id,
      }),
    );
  }

  function abrir({ fondo_inicial, observaciones = null }) {
    if (!Number.isInteger(fondo_inicial) || fondo_inicial < 0)
      throw new ErrorNegocio('El fondo inicial no es válido.');
    return db().transaction(() => {
      if (abierta()) throw new ErrorNegocio('Ya hay una caja abierta.', { estado: 409 });
      const id = Number(repo.insertar(db(), { abierta_en: ctx.ahora(), fondo_inicial, observaciones }));
      if (fondo_inicial > 0) {
        registrarMovimiento({
          tipo: 'apertura',
          medio_pago_id: ctx.servicios.mediosPago.efectivo().id,
          monto: fondo_inicial,
          descripcion: 'Fondo inicial',
        });
      }
      ctx.servicios.auditoria.registrar('caja_abierta', {
        entidad: 'caja',
        entidad_id: id,
        detalle: { fondo: formatearPesos(fondo_inicial) },
      });
      return resumen(id);
    })();
  }

  /** Ingreso o retiro manual de efectivo con motivo. */
  function movimientoManual({ tipo, monto, motivo }) {
    if (!['ingreso', 'retiro'].includes(tipo))
      throw new ErrorNegocio('El movimiento debe ser un ingreso o un retiro.');
    if (!Number.isInteger(monto) || monto <= 0) throw new ErrorNegocio('El monto debe ser mayor a cero.');
    const texto = String(motivo ?? '').trim();
    if (!texto) throw new ErrorNegocio('Escribí el motivo del movimiento.');
    return db().transaction(() => {
      const caja = exigirAbierta();
      const efectivo = ctx.servicios.mediosPago.efectivo();
      const id = registrarMovimiento({
        tipo,
        medio_pago_id: efectivo.id,
        monto: tipo === 'retiro' ? -monto : monto,
        descripcion: texto,
      });
      ctx.servicios.auditoria.registrar(tipo === 'retiro' ? 'caja_retiro' : 'caja_ingreso', {
        entidad: 'caja',
        entidad_id: caja.id,
        detalle: { monto: formatearPesos(monto), motivo: texto },
      });
      return repo.obtenerMovimiento(db(), id);
    })();
  }

  /** Estado completo de una caja: esperado por medio de pago, totales y movimientos. */
  function resumen(cajaId) {
    const caja = repo.obtener(db(), cajaId);
    if (!caja) throw noEncontrado('la caja');
    const porMedio = repo.esperadoPorMedio(db(), cajaId).filter((m) => m.activo || m.movimientos > 0);
    const porTipo = Object.fromEntries(repo.totalesPorTipo(db(), cajaId).map((t) => [t.tipo, t]));
    const ventas = db()
      .prepare(
        "SELECT COUNT(*) AS cantidad, COALESCE(SUM(total), 0) AS total FROM ventas WHERE caja_id = ? AND estado = 'completada'",
      )
      .get(cajaId);
    return {
      caja,
      por_medio: porMedio,
      totales: {
        ventas: ventas.total,
        cantidad_ventas: ventas.cantidad,
        ingresos: porTipo.ingreso?.total ?? 0,
        retiros: -(porTipo.retiro?.total ?? 0),
        anulaciones: -(porTipo.anulacion?.total ?? 0),
        pagos_proveedores: -(porTipo.pago_proveedor?.total ?? 0),
        gastos: -(porTipo.gasto?.total ?? 0),
        esperado_total: porMedio.reduce((s, m) => s + m.esperado, 0),
      },
      movimientos: repo.movimientos(db(), cajaId),
      arqueo: caja.estado === 'cerrada' ? repo.arqueos(db(), cajaId) : null,
    };
  }

  /**
   * Cierra la caja abierta con el arqueo.
   * contados: [{ medio_pago_id, contado }]. Los medios no informados se toman como contado 0.
   */
  function cerrar({ contados = [], observaciones = null }) {
    const resultado = db().transaction(() => {
      const caja = exigirAbierta();
      const mapa = new Map();
      for (const c of contados) {
        if (!Number.isInteger(c.contado) || c.contado < 0)
          throw new ErrorNegocio('Los montos contados no pueden ser negativos.');
        mapa.set(c.medio_pago_id, c.contado);
      }
      const esperados = repo.esperadoPorMedio(db(), caja.id).filter((m) => m.activo || m.movimientos > 0);
      let diferenciaTotal = 0;
      for (const m of esperados) {
        const contado = mapa.get(m.medio_pago_id) ?? 0;
        const diferencia = contado - m.esperado;
        diferenciaTotal += diferencia;
        repo.insertarArqueo(db(), {
          caja_id: caja.id,
          medio_pago_id: m.medio_pago_id,
          esperado: m.esperado,
          contado,
          diferencia,
        });
      }
      repo.cerrar(db(), caja.id, {
        cerrada_en: ctx.ahora(),
        diferencia_total: diferenciaTotal,
        observaciones,
      });
      ctx.servicios.auditoria.registrar('caja_cerrada', {
        entidad: 'caja',
        entidad_id: caja.id,
        detalle: { diferencia: formatearPesos(diferenciaTotal) },
      });
      return resumen(caja.id);
    })();
    // Respaldo automático al cerrar la caja (si falla no impide el cierre).
    try {
      resultado.respaldo = ctx.servicios.respaldos?.crearSincronico?.('cierre de caja') ?? null;
    } catch (e) {
      ctx.logger?.error?.({ err: e }, 'No se pudo hacer el respaldo al cerrar la caja');
      resultado.respaldo_error = 'No se pudo hacer el respaldo automático. Revisá la carpeta de respaldos.';
    }
    return resultado;
  }

  function historial({ limite = 60, desde = 0 } = {}) {
    return repo.historial(db(), limite, desde);
  }

  /** Verificación de integridad: suma de movimientos = esperado del arqueo; pagos de ventas = movimientos de venta. */
  function verificarIntegridad(cajaId) {
    const r = resumen(cajaId);
    const sumaMovimientos = r.movimientos.reduce((s, m) => s + m.monto, 0);
    const pagosVentas = db()
      .prepare(
        `SELECT COALESCE(SUM(p.monto), 0) FROM venta_pagos p JOIN ventas v ON v.id = p.venta_id WHERE v.caja_id = ?`,
      )
      .pluck()
      .get(cajaId);
    const movVentas = r.movimientos.filter((m) => m.tipo === 'venta').reduce((s, m) => s + m.monto, 0);
    const errores = [];
    if (sumaMovimientos !== r.totales.esperado_total)
      errores.push('La suma de movimientos no coincide con el esperado.');
    if (pagosVentas !== movVentas)
      errores.push('Los pagos de ventas no coinciden con los movimientos de venta.');
    if (r.arqueo) {
      const esperadoArqueo = r.arqueo.reduce((s, a) => s + a.esperado, 0);
      if (esperadoArqueo !== sumaMovimientos) errores.push('El arqueo no coincide con los movimientos.');
    }
    return { ok: errores.length === 0, errores, suma_movimientos: sumaMovimientos };
  }

  return {
    abierta,
    exigirAbierta,
    registrarMovimiento,
    abrir,
    movimientoManual,
    resumen,
    cerrar,
    historial,
    verificarIntegridad,
  };
}
