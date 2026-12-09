import * as repo from '../repositorios/ventas.js';
import { ErrorNegocio, noEncontrado, pinRequerido } from '../lib/errores.js';
import {
  analizarPagos,
  calcularTotales,
  gramosDesdeImporte,
  importeItem,
  porcentajeEfectivo,
} from '../compartido/calculos.js';
import { formatearPesos } from '../compartido/dinero.js';
import { interpretarEtiqueta } from '../balanza/parser.js';
import { sumarDias } from '../lib/fechas.js';

/** Tope de importes (centavos) para no perder precisión: $ 10.000 millones. */
const MAX_IMPORTE = 1_000_000_000_000;
const ORIGENES = ['escaneo', 'balanza', 'busqueda', 'generico'];

export function crearServicioVentas(ctx) {
  const db = () => ctx.db;

  /**
   * Interpreta un código leído en la caja. Si coincide con el formato de balanza configurado se usa el parser;
   * si no, se busca como código de barras común. Devuelve un ítem listo para agregar al carrito.
   */
  function resolverCodigo(codigo) {
    const texto = String(codigo ?? '').trim();
    if (!texto) throw new ErrorNegocio('No se leyó ningún código.');
    const balanza = ctx.servicios.configuracion.obtener('balanza');
    if (balanza.habilitada && balanza.formato) {
      const etiqueta = interpretarEtiqueta(texto, balanza.formato);
      if (etiqueta.coincide) {
        // Si además existe un producto con ese código exacto, gana el código común.
        const exacto = ctx.servicios.productos.porCodigoBarras(texto);
        if (!exacto) return itemDesdeEtiqueta(etiqueta);
      }
    }
    const producto = ctx.servicios.productos.porCodigoBarras(texto);
    if (!producto) {
      throw new ErrorNegocio(`No hay ningún producto con el código ${texto}. Buscalo por nombre con F4.`, {
        codigo: 'CODIGO_DESCONOCIDO',
        estado: 404,
      });
    }
    if (!producto.activo) throw new ErrorNegocio(`"${producto.nombre}" está desactivado.`);
    const requiereCantidad = producto.unidad === 'kg';
    const cantidad = requiereCantidad ? 0 : 1;
    return {
      tipo: 'producto',
      requiere_cantidad: requiereCantidad,
      item: {
        producto_id: producto.id,
        descripcion: producto.nombre,
        unidad: producto.unidad,
        cantidad,
        precio_unitario: producto.precio,
        importe: importeItem(producto.precio, cantidad, producto.unidad),
        origen: 'escaneo',
        codigo_leido: texto,
      },
      stock_actual: producto.stock_actual,
      advertencias: [],
    };
  }

  function itemDesdeEtiqueta(etiqueta) {
    if (!etiqueta.valido) {
      throw new ErrorNegocio(etiqueta.errores.join(' '), {
        codigo: 'ETIQUETA_INVALIDA',
        datos: { etiqueta },
      });
    }
    const producto = ctx.servicios.productos.porPlu(etiqueta.plu);
    if (!producto) {
      throw new ErrorNegocio(
        `La etiqueta es del PLU ${etiqueta.plu}, pero ningún producto tiene ese PLU. Cargalo en Productos.`,
        {
          codigo: 'PLU_DESCONOCIDO',
          estado: 404,
          datos: { etiqueta },
        },
      );
    }
    if (!producto.activo) throw new ErrorNegocio(`"${producto.nombre}" está desactivado.`);
    if (producto.precio <= 0) throw new ErrorNegocio(`"${producto.nombre}" no tiene precio cargado.`);
    const advertencias = [];
    let cantidad;
    let importe;
    let importeFijo = null;
    if (etiqueta.gramos != null) {
      cantidad = producto.unidad === 'kg' ? etiqueta.gramos : Math.max(1, Math.round(etiqueta.gramos / 1000));
      importe = importeItem(producto.precio, cantidad, producto.unidad);
      advertencias.push(
        'El importe se calculó con el precio del sistema; puede diferir del que imprimió la balanza.',
      );
    } else {
      importeFijo = etiqueta.importe;
      importe = etiqueta.importe;
      cantidad =
        producto.unidad === 'kg' ? Math.max(1, gramosDesdeImporte(etiqueta.importe, producto.precio)) : 1;
      advertencias.push(
        'Se cobra el importe de la etiqueta; el peso se calculó con el precio del sistema y puede diferir.',
      );
    }
    return {
      tipo: 'balanza',
      requiere_cantidad: false,
      item: {
        producto_id: producto.id,
        descripcion: producto.nombre,
        unidad: producto.unidad,
        cantidad,
        precio_unitario: producto.precio,
        importe,
        importe_fijo: importeFijo,
        origen: 'balanza',
        codigo_leido: etiqueta.codigo,
      },
      etiqueta,
      stock_actual: producto.stock_actual,
      advertencias,
    };
  }

  /** Recalcula un ítem del carrito con los datos actuales del servidor. */
  function prepararItem(it, indice) {
    const n = indice + 1;
    if (!it || typeof it !== 'object') throw new ErrorNegocio(`El ítem ${n} no es válido.`);
    const origen = ORIGENES.includes(it.origen) ? it.origen : 'busqueda';
    if (origen === 'generico' || it.producto_id == null) {
      const descripcion = String(it.descripcion ?? '').trim() || 'Varios';
      if (!Number.isInteger(it.importe) || it.importe <= 0 || it.importe > MAX_IMPORTE)
        throw new ErrorNegocio(`El importe del ítem "${descripcion}" no es válido.`);
      return {
        producto_id: null,
        descripcion: descripcion.slice(0, 80),
        unidad: 'unidad',
        cantidad: 1,
        precio_unitario: it.importe,
        importe: it.importe,
        origen: 'generico',
        codigo_leido: null,
      };
    }
    const producto = ctx.servicios.productos.obtener(it.producto_id);
    if (!producto.activo) throw new ErrorNegocio(`"${producto.nombre}" está desactivado.`);
    let cantidad = it.cantidad;
    let importe;
    if (Number.isInteger(it.importe_fijo) && it.importe_fijo > 0) {
      importe = it.importe_fijo;
      cantidad =
        producto.unidad === 'kg' ? Math.max(1, gramosDesdeImporte(importe, producto.precio)) : cantidad;
    }
    if (!Number.isInteger(cantidad) || cantidad <= 0) {
      throw new ErrorNegocio(
        `Indicá ${producto.unidad === 'kg' ? 'el peso' : 'la cantidad'} de "${producto.nombre}".`,
      );
    }
    if (cantidad > 1_000_000)
      throw new ErrorNegocio(`La cantidad de "${producto.nombre}" es demasiado grande.`);
    importe ??= importeItem(producto.precio, cantidad, producto.unidad);
    return {
      producto_id: producto.id,
      descripcion: producto.nombre,
      unidad: producto.unidad,
      cantidad,
      precio_unitario: producto.precio,
      importe,
      origen,
      codigo_leido: it.codigo_leido ? String(it.codigo_leido).slice(0, 40) : null,
      // Alícuota de IVA con la que se vende (se usa al facturar como Responsable Inscripto).
      alicuota_iva: producto.alicuota_iva ?? null,
    };
  }

  function normalizarDescuento(descuento) {
    if (!descuento || !descuento.valor) return null;
    if (!['porcentaje', 'monto'].includes(descuento.tipo))
      throw new ErrorNegocio('El tipo de descuento no es válido.');
    if (!Number.isInteger(descuento.valor) || descuento.valor < 0)
      throw new ErrorNegocio('El descuento no es válido.');
    if (descuento.tipo === 'porcentaje' && descuento.valor > 10000)
      throw new ErrorNegocio('El descuento no puede superar el 100 %.');
    return { tipo: descuento.tipo, valor: descuento.valor };
  }

  /** ¿El descuento supera los límites configurados? (entonces requiere PIN) */
  function descuentoRequierePin(subtotal, montoDescuento) {
    if (!montoDescuento) return false;
    const lim = ctx.servicios.configuracion.obtener('descuentos');
    return (
      porcentajeEfectivo(subtotal, montoDescuento) > lim.limite_porcentaje ||
      montoDescuento > lim.limite_monto
    );
  }

  /** Calcula totales y pagos sin guardar (para validar antes de cobrar). */
  function calcular({ items, descuento, pagos }) {
    if (!Array.isArray(items) || items.length === 0) throw new ErrorNegocio('La venta no tiene productos.');
    const preparados = items.map(prepararItem);
    const desc = normalizarDescuento(descuento);
    const totales = calcularTotales(preparados, desc);
    if (totales.subtotal > MAX_IMPORTE) throw new ErrorNegocio('El total de la venta es demasiado grande.');
    const conMedio = (pagos ?? []).map((p) => {
      if (!Number.isInteger(p.monto) || p.monto <= 0)
        throw new ErrorNegocio('Los montos de pago deben ser mayores a cero.');
      const medio = ctx.servicios.mediosPago.obtenerActivo(p.medio_pago_id);
      return {
        medio_pago_id: medio.id,
        es_efectivo: Boolean(medio.es_efectivo),
        monto: p.monto,
        medio: medio.nombre,
      };
    });
    const analisis = analizarPagos(totales.total, conMedio);
    return {
      items: preparados,
      descuento: desc,
      totales,
      pagos: analisis,
      requiere_pin: descuentoRequierePin(totales.subtotal, totales.descuento),
    };
  }

  /**
   * Cobra una venta: valida, guarda venta, ítems y pagos, descuenta stock y registra en la caja. Todo en una transacción.
   * Después intenta facturarla sola si corresponde (pago no efectivo, o "facturar también el efectivo"); no bloquea la venta si falla.
   */
  async function cobrar(datos, { autorizado = false } = {}) {
    const resultado = db().transaction(() => {
      const caja = ctx.servicios.caja.exigirAbierta();
      const calc = calcular(datos);
      if (calc.totales.total <= 0) throw new ErrorNegocio('El total de la venta tiene que ser mayor a cero.');
      if (calc.requiere_pin && !autorizado)
        throw pinRequerido('El descuento supera el límite permitido: necesita el PIN del dueño.');
      if (!calc.pagos.valido) throw new ErrorNegocio(calc.pagos.error, { codigo: 'PAGO_INCOMPLETO' });
      const r = datos.receptor ?? null;
      const ventaId = Number(
        repo.insertarVenta(db(), {
          caja_id: caja.id,
          fecha: ctx.ahora(),
          subtotal: calc.totales.subtotal,
          descuento_tipo: calc.descuento?.tipo ?? null,
          descuento_valor: calc.descuento?.valor ?? null,
          descuento_monto: calc.totales.descuento,
          total: calc.totales.total,
          receptor_tipo_doc: r?.tipo_doc ?? null,
          receptor_nro_doc: r?.nro_doc ?? null,
          receptor_nombre: r?.nombre ?? null,
          receptor_condicion_iva: r?.condicion_iva ?? null,
        }),
      );
      const advertencias = [];
      for (const it of calc.items) {
        repo.insertarItem(db(), { ...it, venta_id: ventaId });
        // El stock no se usa en este comercio: se sigue registrando el movimiento (por si se reactiva)
        // pero ya no se avisa cuando queda en negativo.
        if (it.producto_id) {
          ctx.servicios.stock.aplicarMovimiento(it.producto_id, 'venta', -it.cantidad, {
            referencia_tipo: 'venta',
            referencia_id: ventaId,
          });
        }
      }
      for (const p of calc.pagos.aplicados) {
        repo.insertarPago(db(), {
          venta_id: ventaId,
          medio_pago_id: p.medio_pago_id,
          monto: p.monto,
          recibido: p.recibido,
          vuelto: p.vuelto,
        });
        ctx.servicios.caja.registrarMovimiento({
          tipo: 'venta',
          medio_pago_id: p.medio_pago_id,
          monto: p.monto,
          descripcion: `Venta N° ${ventaId}`,
          referencia_tipo: 'venta',
          referencia_id: ventaId,
        });
      }
      if (calc.requiere_pin) {
        ctx.servicios.auditoria.registrar('descuento_autorizado', {
          entidad: 'venta',
          entidad_id: ventaId,
          detalle: {
            descuento: formatearPesos(calc.totales.descuento),
            subtotal: formatearPesos(calc.totales.subtotal),
          },
        });
      }
      if (Number.isInteger(datos.suspendida_id)) repo.eliminarSuspendida(db(), datos.suspendida_id);
      return { venta_id: ventaId, vuelto: calc.pagos.vuelto, advertencias };
    })();

    // Facturación automática y sin pedir datos: toda venta con algún pago que NO sea en efectivo (tarjeta,
    // transferencia, QR…) se factura sola como consumidor final. Las de efectivo puro no, salvo que se
    // active "Facturar también las ventas en efectivo". Si no se puede (sin internet, monto que exige
    // identificar al cliente…), la venta se cobra igual y queda en "Pendientes de facturar".
    const fact = ctx.servicios.configuracion.obtener('facturacion');
    const hayPagoNoEfectivo = repo.pagos(db(), resultado.venta_id).some((p) => !p.es_efectivo);
    if (fact.modo !== 'deshabilitado' && (fact.facturar_todas || hayPagoNoEfectivo)) {
      try {
        const f = await ctx.servicios.facturacion.facturarVenta(resultado.venta_id);
        if (!f.ok) resultado.advertencias.push(`${f.error} Quedó en la cola de pendientes de facturar.`);
      } catch (e) {
        resultado.advertencias.push(e.message);
      }
    }
    return { ...resultado, venta: obtener(resultado.venta_id) };
  }

  function obtener(id) {
    const venta = repo.obtener(db(), id);
    if (!venta) throw noEncontrado('la venta');
    return {
      ...venta,
      items: repo.items(db(), id),
      pagos: repo.pagos(db(), id),
      comprobantes: repo.comprobantesDeVenta(db(), id).map((c) => ({ ...c, respuesta: undefined })),
      cambios_pago: repo.cambiosPago(db(), id),
    };
  }

  function listar(filtros = {}) {
    let { desde, hasta } = filtros;
    if (filtros.fecha) {
      desde = `${filtros.fecha} 00:00:00`;
      hasta = `${sumarDias(filtros.fecha, 1)} 00:00:00`;
    }
    return repo.listar(db(), { ...filtros, desde, hasta });
  }

  /**
   * Anula una venta (requiere PIN): repone stock y revierte el dinero en la caja abierta.
   * Si la venta tiene factura autorizada, primero emite la nota de crédito; si no se puede, no anula.
   */
  async function anular(id, { motivo, codigo }, { autorizado = false } = {}) {
    const texto = String(motivo ?? '').trim();
    if (!texto) throw new ErrorNegocio('Escribí el motivo de la anulación.');
    const venta = repo.obtener(db(), id);
    if (!venta) throw noEncontrado('la venta');
    // Con un código de barras de anulación vigente, solo se anula escaneándolo. Mientras no se haya
    // generado ninguno, sigue valiendo el PIN del dueño como siempre.
    if (ctx.servicios.anulacion.codigoActivo()) ctx.servicios.anulacion.exigirCodigoParaAnular(id, codigo);
    else if (!autorizado) throw pinRequerido('Anular una venta necesita el PIN del dueño.');
    if (venta.estado === 'anulada') throw new ErrorNegocio('Esta venta ya estaba anulada.');
    ctx.servicios.caja.exigirAbierta();
    let notaCreditoId = null;
    if (ctx.servicios.facturacion.tieneFacturaAutorizada(id)) {
      notaCreditoId = await ctx.servicios.facturacion.emitirNotaCredito(id);
    }
    db().transaction(() => {
      const caja = ctx.servicios.caja.exigirAbierta();
      const cambios = repo.marcarAnulada(db(), id, {
        anulada_en: ctx.ahora(),
        anulada_caja_id: caja.id,
        motivo: texto,
      });
      if (!cambios) throw new ErrorNegocio('Esta venta ya estaba anulada.');
      for (const it of repo.items(db(), id)) {
        if (it.producto_id) {
          ctx.servicios.stock.aplicarMovimiento(it.producto_id, 'anulacion', it.cantidad, {
            motivo: `Anulación venta N° ${id}`,
            referencia_tipo: 'venta',
            referencia_id: id,
          });
        }
      }
      for (const p of repo.pagos(db(), id)) {
        ctx.servicios.caja.registrarMovimiento({
          tipo: 'anulacion',
          medio_pago_id: p.medio_pago_id,
          monto: -p.monto,
          descripcion: `Anulación venta N° ${id}`,
          referencia_tipo: 'venta',
          referencia_id: id,
        });
      }
      if (venta.estado_fiscal === 'pendiente' || venta.estado_fiscal === 'error') {
        repo.actualizarEstadoFiscal(db(), id, 'no_facturada', null);
      }
      ctx.servicios.auditoria.registrar('venta_anulada', {
        entidad: 'venta',
        entidad_id: id,
        detalle: {
          total: formatearPesos(venta.total),
          motivo: texto,
          nota_credito_id: notaCreditoId,
          terminal: ctx.servicios.anulacion.terminal(),
        },
      });
    })();
    return obtener(id);
  }

  /**
   * Cambia el medio de pago de UN pago de una venta (no toca montos ni ítems). Cualquier usuario puede hacerlo.
   * Actualiza el pago y su movimiento en la caja, de modo que el esperado por medio y el cierre cuadren, y deja
   * auditoría. Solo en ventas cobradas de la caja que sigue abierta. Si pasa a un medio que se factura, la factura.
   */
  async function cambiarMedioPago(id, { medio_pago_id, venta_pago_id = null }) {
    const venta = repo.obtener(db(), id);
    if (!venta) throw noEncontrado('la venta');
    if (venta.estado !== 'completada')
      throw new ErrorNegocio('No se puede cambiar el método de pago de una venta anulada.');
    const caja = ctx.servicios.caja.exigirAbierta();
    if (venta.caja_id !== caja.id)
      throw new ErrorNegocio(
        'Esta venta es de una caja que ya se cerró: su cierre quedaría distinto. Consultá con el dueño cómo corregirla.',
        { codigo: 'CAJA_CERRADA_PARA_CAMBIO', estado: 409 },
      );
    const nuevo = ctx.servicios.mediosPago.obtenerActivo(medio_pago_id);
    const pagos = repo.pagos(db(), id);
    const pago = venta_pago_id
      ? pagos.find((p) => p.id === venta_pago_id)
      : pagos.length === 1
        ? pagos[0]
        : null;
    if (!pago) throw new ErrorNegocio('Elegí cuál de los pagos de la venta querés cambiar.');
    if (pago.medio_pago_id === nuevo.id) throw new ErrorNegocio('Ese pago ya está con ese método.');
    const viejoEsEfectivo = Boolean(pago.es_efectivo);
    if (!viejoEsEfectivo && nuevo.es_efectivo && ctx.servicios.facturacion.tieneFacturaAutorizada(id)) {
      throw new ErrorNegocio(
        'Esta venta ya está facturada por Postnet. Para pasarla a efectivo hay que anularla y cobrarla de nuevo.',
        { codigo: 'VENTA_FACTURADA', estado: 409 },
      );
    }
    db().transaction(() => {
      repo.actualizarPagoMedio(db(), pago.id, { medio_pago_id: nuevo.id, recibido: pago.monto, vuelto: 0 });
      const movimientos = repo.moverMovimientoDeVenta(db(), id, {
        medio_anterior_id: pago.medio_pago_id,
        medio_nuevo_id: nuevo.id,
        monto: pago.monto,
      });
      if (movimientos !== 1) throw new ErrorNegocio('No se encontró el movimiento de caja de ese pago.');
      repo.insertarCambioPago(db(), {
        venta_id: id,
        venta_pago_id: pago.id,
        medio_anterior_id: pago.medio_pago_id,
        medio_nuevo_id: nuevo.id,
        monto: pago.monto,
        fecha: ctx.ahora(),
        caja_id: caja.id,
        terminal: ctx.servicios.anulacion.terminal(),
      });
      ctx.servicios.auditoria.registrar('venta_medio_pago_cambiado', {
        entidad: 'venta',
        entidad_id: id,
        detalle: {
          de: pago.medio,
          a: nuevo.nombre,
          monto: formatearPesos(pago.monto),
          terminal: ctx.servicios.anulacion.terminal(),
        },
      });
      const integridad = ctx.servicios.caja.verificarIntegridad(caja.id);
      if (!integridad.ok)
        throw new ErrorNegocio(`El cambio dejaría la caja desbalanceada: ${integridad.errores.join(' ')}`);
      const fact = ctx.servicios.configuracion.obtener('facturacion');
      const sigueNoEfectivo = repo.pagos(db(), id).some((p) => !p.es_efectivo);
      if (!sigueNoEfectivo && !fact.facturar_todas && ['pendiente', 'error'].includes(venta.estado_fiscal))
        repo.actualizarEstadoFiscal(db(), id, 'no_facturada', null);
    })();

    // Si ahora hay un pago no efectivo y la venta todavía no tiene factura, se factura como en un cobro nuevo.
    const advertencias = [];
    const fact = ctx.servicios.configuracion.obtener('facturacion');
    const actual = repo.obtener(db(), id);
    if (
      fact.modo !== 'deshabilitado' &&
      !nuevo.es_efectivo &&
      actual.estado_fiscal !== 'facturada' &&
      !ctx.servicios.facturacion.tieneFacturaAutorizada(id)
    ) {
      try {
        const f = await ctx.servicios.facturacion.facturarVenta(id);
        if (!f.ok) advertencias.push(`${f.error} Quedó en la cola de pendientes de facturar.`);
      } catch (e) {
        advertencias.push(e.message);
      }
    }
    return { venta: obtener(id), advertencias };
  }

  // ---------------------------------------------------------------- Suspendidas

  function suspender({ items, descuento = null, descripcion = null }) {
    if (!Array.isArray(items) || items.length === 0)
      throw new ErrorNegocio('No hay productos para suspender.');
    const preparados = items.map(prepararItem);
    const totales = calcularTotales(preparados, normalizarDescuento(descuento));
    const id = Number(
      repo.insertarSuspendida(db(), {
        creada_en: ctx.ahora(),
        descripcion: descripcion ? String(descripcion).slice(0, 60) : null,
        total: totales.total,
        datos: JSON.stringify({
          items: items.map((it, i) => ({ ...it, ...preparados[i], importe_fijo: it.importe_fijo ?? null })),
          descuento,
        }),
      }),
    );
    return { id, total: totales.total };
  }

  const suspendidas = () =>
    repo.listarSuspendidas(db()).map((s) => {
      const datos = JSON.parse(s.datos);
      return {
        id: s.id,
        creada_en: s.creada_en,
        descripcion: s.descripcion,
        total: s.total,
        cantidad_items: datos.items.length,
      };
    });

  /** Devuelve los datos de una venta suspendida y la quita de la lista. */
  function retomar(id) {
    const s = repo.obtenerSuspendida(db(), id);
    if (!s) throw noEncontrado('la venta suspendida');
    repo.eliminarSuspendida(db(), id);
    return { id: s.id, ...JSON.parse(s.datos) };
  }

  function descartarSuspendida(id) {
    if (!repo.eliminarSuspendida(db(), id)) throw noEncontrado('la venta suspendida');
  }

  return {
    resolverCodigo,
    calcular,
    cobrar,
    obtener,
    listar,
    anular,
    cambiarMedioPago,
    suspender,
    suspendidas,
    retomar,
    descartarSuspendida,
  };
}
