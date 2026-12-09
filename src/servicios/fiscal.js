import { sql } from '../db/conexion.js';
import { ErrorNegocio } from '../lib/errores.js';
import { NOMBRES_COMPROBANTE } from '../facturacion/index.js';
import { sumarDias } from '../lib/fechas.js';

const TASAS_LIBRO = [0, 250, 500, 1050, 2100, 2700];
const etiquetaTasa = (t) => `${String(t / 100).replace('.', ',')}%`;

/** Resúmenes fiscales (neto / IVA / total por tipo de comprobante) y Libro IVA Ventas. */
export function crearServicioFiscal(ctx) {
  const db = () => ctx.db;
  const leer = (t) => {
    try {
      return t ? JSON.parse(t) : [];
    } catch {
      return [];
    }
  };

  /** Comprobantes autorizados con validez fiscal (se excluyen homologación y simulados). El signo es negativo en las NC. */
  const validos = `estado = 'autorizado' AND simulado = 0 AND (ambiente IS NULL OR ambiente = 'produccion')`;

  /** Resumen por tipo de comprobante de lo emitido entre dos momentos (texto 'AAAA-MM-DD HH:MM:SS'); las NC restan. */
  function resumen(desde, hasta) {
    const filas = sql(
      db(),
      `SELECT tipo_comprobante, clase, COUNT(*) AS cantidad, SUM(importe_neto) AS neto, SUM(importe_iva) AS iva,
         SUM(importe_total) AS total, SUM(importe_no_gravado + importe_exento) AS exento
       FROM comprobantes WHERE ${validos} AND creado_en >= ? AND creado_en < ? GROUP BY tipo_comprobante, clase ORDER BY tipo_comprobante`,
    ).all(desde, hasta);
    const porTipo = filas.map((f) => {
      const signo = f.clase === 'nota_credito' ? -1 : 1;
      return {
        tipo_comprobante: f.tipo_comprobante,
        nombre: NOMBRES_COMPROBANTE[f.tipo_comprobante] ?? `Tipo ${f.tipo_comprobante}`,
        cantidad: f.cantidad,
        neto: signo * f.neto,
        iva: signo * f.iva,
        exento_no_gravado: signo * (f.exento ?? 0),
        total: signo * f.total,
      };
    });
    const suma = (k) => porTipo.reduce((s, t) => s + t[k], 0);
    return {
      por_tipo: porTipo,
      totales: {
        neto: suma('neto'),
        iva: suma('iva'),
        exento_no_gravado: suma('exento_no_gravado'),
        total: suma('total'),
      },
    };
  }

  /** Filas del Libro IVA Ventas de un mes ('AAAA-MM'), opcionalmente de un solo punto de venta. */
  function libroIva({ mes, puntoVenta = null }) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes ?? '')))
      throw new ErrorNegocio('El mes tiene que ser AAAA-MM.');
    const desde = `${mes}-01`;
    const [a, m] = mes.split('-').map(Number);
    const hasta = sumarDias(`${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`, 1);
    const filas = sql(
      db(),
      `SELECT * FROM comprobantes WHERE ${validos} AND fecha_emision >= @desde AND fecha_emision < @hasta
         ${puntoVenta ? 'AND punto_venta = @pv' : ''} ORDER BY punto_venta, fecha_emision, tipo_comprobante, numero`,
    ).all({ desde, hasta, ...(puntoVenta ? { pv: Number(puntoVenta) } : {}) });
    return filas.map((c) => {
      const signo = c.clase === 'nota_credito' ? -1 : 1;
      const fila = {
        fecha: c.fecha_emision,
        tipo: NOMBRES_COMPROBANTE[c.tipo_comprobante] ?? c.tipo_comprobante,
        punto_venta: c.punto_venta,
        numero: c.numero,
        cae: c.cae,
        receptor_documento:
          c.receptor_tipo_doc === 'CF' || !c.receptor_tipo_doc
            ? 'Consumidor final'
            : `${c.receptor_tipo_doc} ${c.receptor_nro_doc ?? ''}`.trim(),
        receptor_nombre: c.receptor_nombre ?? '',
        condicion_iva: c.receptor_condicion_iva ?? 'consumidor_final',
      };
      const lineas = leer(c.iva_detalle);
      for (const t of TASAS_LIBRO) {
        const l = lineas.find((x) => x.tasa === t);
        fila[`neto_${etiquetaTasa(t)}`] = l ? signo * l.base : 0;
      }
      for (const t of TASAS_LIBRO.filter((x) => x > 0)) {
        const l = lineas.find((x) => x.tasa === t);
        fila[`iva_${etiquetaTasa(t)}`] = l ? signo * l.importe : 0;
      }
      fila.exento = signo * (c.importe_exento ?? 0);
      fila.no_gravado = signo * (c.importe_no_gravado ?? 0);
      // Comprobantes C (monotributo, sin IVA discriminado): todo el importe va como no gravado.
      if (c.letra === 'C') fila.no_gravado = signo * c.importe_total;
      fila.total = signo * c.importe_total;
      return fila;
    });
  }

  const centavosATexto = (n) => (typeof n === 'number' ? (n / 100).toFixed(2).replace('.', ',') : (n ?? ''));

  /** CSV (separado por punto y coma, importes en pesos con coma decimal) listo para abrir en Excel. */
  function libroIvaCsv(filas) {
    const columnas = filas.length
      ? Object.keys(filas[0])
      : ['fecha', 'tipo', 'punto_venta', 'numero', 'cae', 'total'];
    const esImporte = (c) => /^(neto_|iva_|exento|no_gravado|total)/.test(c);
    const celda = (v) => {
      const t = String(v ?? '');
      return /[;"\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
    };
    const lineas = [columnas.join(';')];
    for (const f of filas)
      lineas.push(columnas.map((c) => celda(esImporte(c) ? centavosATexto(f[c]) : f[c])).join(';'));
    // Marca BOM al principio para que Excel abra el CSV con acentos.
    return `${String.fromCharCode(0xfeff)}${lineas.join('\r\n')}\r\n`;
  }

  return { resumen, libroIva, libroIvaCsv };
}
