import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as repoVentas from '../repositorios/ventas.js';
import { ErrorNegocio, noEncontrado } from '../lib/errores.js';
import {
  crearFacturador,
  FacturacionNoConfigurada,
  NOMBRES_COMPROBANTE,
  TIPOS_COMPROBANTE,
} from '../facturacion/index.js';
import { formatearPesos } from '../compartido/dinero.js';

/** Orquesta la facturación electrónica de ventas a través del Facturador configurado. */
export function crearServicioFacturacion(ctx) {
  const db = () => ctx.db;
  const config = () => ctx.servicios.configuracion.obtener('facturacion');
  const carpetaCert = () => join(ctx.dataDir, 'cert');

  function facturador() {
    if (ctx.fabricaFacturador) return ctx.fabricaFacturador(config());
    return crearFacturador(config(), {
      ultimoNumero: (pv, tipo) => repoVentas.ultimoNumeroComprobante(db(), pv, tipo),
      hoy: () => ctx.hoy(),
      dataDir: ctx.dataDir,
    });
  }

  function estadoCertificados() {
    const info = (archivo) => {
      const ruta = join(carpetaCert(), archivo);
      if (!existsSync(ruta)) return { cargado: false };
      return { cargado: true, actualizado_en: statSync(ruta).mtime.toISOString() };
    };
    return { certificado: info('certificado.crt'), clave: info('clave.key') };
  }

  /** Estado general para mostrar en la UI. */
  async function estado() {
    const c = config();
    const est = await facturador().estado();
    const faltantes = [];
    if (!c.cuit) faltantes.push('CUIT del comercio');
    if (!c.punto_venta) faltantes.push('Punto de venta');
    const certs = estadoCertificados();
    if (c.modo === 'arca') {
      if (!certs.certificado.cargado) faltantes.push('Certificado digital');
      if (!certs.clave.cargado) faltantes.push('Clave privada');
    }
    if (c.condicion_fiscal === 'responsable_inscripto' && c.umbral_identificacion_b == null) {
      faltantes.push(
        'Monto desde el cual la Factura B exige identificar al cliente (verificar valor vigente)',
      );
    }
    const pendientes = db()
      .prepare(
        "SELECT COUNT(*) FROM ventas WHERE estado = 'completada' AND estado_fiscal IN ('pendiente', 'error')",
      )
      .pluck()
      .get();
    return { ...est, configuracion: c, faltantes, certificados: certs, pendientes };
  }

  /** Guarda certificado o clave privada en /data/cert. Nunca se devuelven al frontend. */
  function guardarArchivo(tipo, contenido) {
    if (!['certificado', 'clave'].includes(tipo)) throw new ErrorNegocio('Tipo de archivo inválido.');
    const texto = String(contenido ?? '');
    if (!texto.includes('-----BEGIN')) {
      throw new ErrorNegocio(
        'El archivo no parece un certificado o clave en formato PEM (debe empezar con -----BEGIN).',
      );
    }
    if (texto.length > 20000) throw new ErrorNegocio('El archivo es demasiado grande.');
    mkdirSync(carpetaCert(), { recursive: true });
    writeFileSync(join(carpetaCert(), tipo === 'certificado' ? 'certificado.crt' : 'clave.key'), texto, {
      mode: 0o600,
    });
    ctx.servicios.auditoria.registrar('facturacion_archivo_cargado', { detalle: { tipo } });
    return estadoCertificados();
  }

  /** Determina letra y tipo de comprobante según la condición fiscal del comercio y del receptor. */
  function tipoComprobante(clase, receptor) {
    const c = config();
    let letra;
    if (c.condicion_fiscal === 'monotributo') letra = 'C';
    else
      letra =
        receptor?.condicion_iva === 'responsable_inscripto' && receptor?.tipo_doc === 'CUIT' ? 'A' : 'B';
    return { letra, tipo: TIPOS_COMPROBANTE[clase][letra] };
  }

  function importes(total, letra) {
    if (letra === 'C') return { importe_neto: total, importe_iva: 0 };
    const alicuota = config().alicuota_iva ?? 2100;
    const neto = Math.round((total * 10000) / (10000 + alicuota));
    return { importe_neto: neto, importe_iva: total - neto };
  }

  function validarReceptor(receptor, total, letra) {
    const r = receptor ?? { tipo_doc: 'CF', nro_doc: null };
    if (r.tipo_doc === 'CUIT' && !/^\d{11}$/.test(String(r.nro_doc ?? '')))
      throw new ErrorNegocio('El CUIT del cliente debe tener 11 números.');
    if (r.tipo_doc === 'DNI' && !/^\d{7,8}$/.test(String(r.nro_doc ?? '')))
      throw new ErrorNegocio('El DNI del cliente debe tener 7 u 8 números.');
    const umbral = config().umbral_identificacion_b;
    if (letra === 'B' && r.tipo_doc === 'CF' && umbral != null && total >= umbral) {
      throw new ErrorNegocio(
        `Las facturas de ${formatearPesos(umbral)} o más tienen que identificar al cliente (CUIT o DNI).`,
        { codigo: 'RECEPTOR_REQUERIDO' },
      );
    }
    return r;
  }

  const autorizada = (ventaId) =>
    repoVentas
      .comprobantesDeVenta(db(), ventaId)
      .find((c) => c.clase === 'factura' && c.estado === 'autorizado') ?? null;

  /**
   * Factura una venta. Si la facturación no está configurada, la venta queda "no facturada" y se informa.
   * Si ARCA falla, la venta queda en "error" y aparece en la cola de pendientes para reintentar.
   */
  async function facturarVenta(ventaId, receptor = null) {
    const venta = repoVentas.obtener(db(), ventaId);
    if (!venta) throw noEncontrado('la venta');
    if (venta.estado !== 'completada') throw new ErrorNegocio('No se puede facturar una venta anulada.');
    if (venta.estado_fiscal === 'facturada' || autorizada(ventaId))
      throw new ErrorNegocio('Esta venta ya está facturada.');
    const c = config();
    const fac = facturador();
    if (c.modo === 'deshabilitado') {
      throw new ErrorNegocio('La facturación electrónica está pendiente de configuración.', {
        codigo: 'FACTURACION_NO_CONFIGURADA',
        estado: 409,
      });
    }
    if (!c.punto_venta)
      throw new ErrorNegocio('Falta configurar el punto de venta de facturación.', { estado: 409 });
    const datosReceptor =
      receptor ??
      (venta.receptor_tipo_doc
        ? {
            tipo_doc: venta.receptor_tipo_doc,
            nro_doc: venta.receptor_nro_doc,
            nombre: venta.receptor_nombre,
            condicion_iva: venta.receptor_condicion_iva,
          }
        : null);
    const { letra, tipo } = tipoComprobante('factura', datosReceptor);
    const r = validarReceptor(datosReceptor, venta.total, letra);
    const montos = importes(venta.total, letra);
    const comprobanteId = db().transaction(() => {
      repoVentas.actualizarReceptor(db(), ventaId, {
        receptor_tipo_doc: r.tipo_doc,
        receptor_nro_doc: r.nro_doc ?? null,
        receptor_nombre: r.nombre ?? null,
        receptor_condicion_iva: r.condicion_iva ?? null,
      });
      // Se descartan intentos fallidos anteriores para no duplicar.
      for (const anterior of repoVentas.comprobantesDeVenta(db(), ventaId)) {
        if (anterior.clase === 'factura' && anterior.estado !== 'autorizado')
          repoVentas.eliminarComprobante(db(), anterior.id);
      }
      repoVentas.actualizarEstadoFiscal(db(), ventaId, 'pendiente');
      return Number(
        repoVentas.insertarComprobante(db(), {
          venta_id: ventaId,
          clase: 'factura',
          tipo_comprobante: tipo,
          letra,
          punto_venta: c.punto_venta,
          fecha_emision: ctx.hoy(),
          importe_total: venta.total,
          ...montos,
          receptor_tipo_doc: r.tipo_doc,
          receptor_nro_doc: r.nro_doc ?? null,
          receptor_nombre: r.nombre ?? null,
          receptor_condicion_iva: r.condicion_iva ?? null,
          creado_en: ctx.ahora(),
        }),
      );
    })();
    try {
      const res = await fac.emitirComprobante({
        tipo_comprobante: tipo,
        punto_venta: c.punto_venta,
        fecha: ctx.hoy(),
        concepto: 1,
        importe_total: venta.total,
        ...montos,
        alicuota_iva: letra === 'C' ? 0 : c.alicuota_iva,
        receptor: {
          tipo_doc: r.tipo_doc,
          nro_doc: r.nro_doc ?? null,
          condicion_iva: r.condicion_iva ?? null,
        },
      });
      db().transaction(() => {
        repoVentas.autorizarComprobante(db(), comprobanteId, {
          numero: res.numero,
          cae: res.cae,
          cae_vencimiento: res.cae_vencimiento,
          qr_datos: res.qr_datos ?? null,
          simulado: res.simulado ? 1 : 0,
          respuesta: JSON.stringify(res.respuesta ?? null),
        });
        repoVentas.actualizarEstadoFiscal(db(), ventaId, 'facturada');
      })();
      return { ok: true, venta: ctx.servicios.ventas.obtener(ventaId) };
    } catch (e) {
      if (e instanceof FacturacionNoConfigurada) {
        db().transaction(() => {
          repoVentas.eliminarComprobante(db(), comprobanteId);
          repoVentas.actualizarEstadoFiscal(db(), ventaId, 'no_facturada');
        })();
        throw new ErrorNegocio(e.message, { codigo: 'FACTURACION_NO_CONFIGURADA', estado: 409 });
      }
      const mensaje = `No se pudo facturar: ${e.message}`;
      db().transaction(() => {
        repoVentas.fallarComprobante(db(), comprobanteId, e.message);
        repoVentas.actualizarEstadoFiscal(db(), ventaId, 'error', mensaje);
      })();
      ctx.logger?.warn?.({ err: e, ventaId }, 'Error al facturar');
      return { ok: false, error: mensaje, venta: ctx.servicios.ventas.obtener(ventaId) };
    }
  }

  /** Emite la nota de crédito de una venta facturada. Lanza si no se puede. */
  async function emitirNotaCredito(ventaId) {
    const venta = repoVentas.obtener(db(), ventaId);
    const factura = autorizada(ventaId);
    if (!factura) return null;
    const fac = facturador();
    const tipo = TIPOS_COMPROBANTE.nota_credito[factura.letra];
    let res;
    try {
      res = await fac.emitirNotaCredito({
        tipo_comprobante: tipo,
        punto_venta: factura.punto_venta,
        fecha: ctx.hoy(),
        concepto: 1,
        importe_total: factura.importe_total,
        importe_neto: factura.importe_neto,
        importe_iva: factura.importe_iva,
        alicuota_iva: factura.letra === 'C' ? 0 : config().alicuota_iva,
        receptor: {
          tipo_doc: factura.receptor_tipo_doc,
          nro_doc: factura.receptor_nro_doc,
          condicion_iva: factura.receptor_condicion_iva,
        },
        comprobante_asociado: {
          tipo_comprobante: factura.tipo_comprobante,
          punto_venta: factura.punto_venta,
          numero: factura.numero,
        },
      });
    } catch (e) {
      if (e instanceof FacturacionNoConfigurada)
        throw new ErrorNegocio(e.message, { codigo: 'FACTURACION_NO_CONFIGURADA', estado: 409 });
      throw new ErrorNegocio(`No se pudo emitir la nota de crédito: ${e.message}. La venta NO se anuló.`, {
        estado: 502,
      });
    }
    return db().transaction(() => {
      const id = Number(
        repoVentas.insertarComprobante(db(), {
          venta_id: ventaId,
          clase: 'nota_credito',
          tipo_comprobante: tipo,
          letra: factura.letra,
          punto_venta: factura.punto_venta,
          fecha_emision: ctx.hoy(),
          importe_total: factura.importe_total,
          importe_neto: factura.importe_neto,
          importe_iva: factura.importe_iva,
          receptor_tipo_doc: factura.receptor_tipo_doc,
          receptor_nro_doc: factura.receptor_nro_doc,
          receptor_nombre: factura.receptor_nombre,
          receptor_condicion_iva: factura.receptor_condicion_iva,
          comprobante_asociado_id: factura.id,
          creado_en: ctx.ahora(),
        }),
      );
      repoVentas.autorizarComprobante(db(), id, {
        numero: res.numero,
        cae: res.cae,
        cae_vencimiento: res.cae_vencimiento,
        qr_datos: res.qr_datos ?? null,
        simulado: res.simulado ? 1 : 0,
        respuesta: JSON.stringify(res.respuesta ?? null),
      });
      ctx.servicios.auditoria.registrar('nota_credito_emitida', {
        entidad: 'venta',
        entidad_id: venta.id,
        detalle: { numero: res.numero },
      });
      return id;
    })();
  }

  function pendientes() {
    return repoVentas.listar(db(), {
      estado: 'completada',
      estados_fiscales: ['pendiente', 'error'],
      limite: 500,
    });
  }

  /** Reintenta todas las ventas pendientes o con error. */
  async function reintentarPendientes() {
    const lista = pendientes();
    const resultado = { total: lista.length, facturadas: 0, con_error: 0, errores: [] };
    for (const v of lista) {
      try {
        const r = await facturarVenta(v.id);
        if (r.ok) resultado.facturadas += 1;
        else {
          resultado.con_error += 1;
          resultado.errores.push({ venta_id: v.id, error: r.error });
        }
      } catch (e) {
        resultado.con_error += 1;
        resultado.errores.push({ venta_id: v.id, error: e.message });
        if (e.codigo === 'FACTURACION_NO_CONFIGURADA') break;
      }
    }
    return resultado;
  }

  return {
    facturador,
    estado,
    guardarArchivo,
    estadoCertificados,
    tipoComprobante,
    facturarVenta,
    emitirNotaCredito,
    tieneFacturaAutorizada: (ventaId) => Boolean(autorizada(ventaId)),
    pendientes,
    reintentarPendientes,
    nombresComprobante: NOMBRES_COMPROBANTE,
  };
}
