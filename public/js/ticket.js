// Ticket no fiscal: impresión en térmica (58/80 mm) con window.print() y descarga en PDF.
import qrcode from '/vendor/qrcode.mjs';
import { estado } from './estado.js';
import { cantidad, cargarScript, crudo, fechaHora, html, pesos } from './ui.js';

const NOMBRES = {
  1: 'Factura A',
  6: 'Factura B',
  11: 'Factura C',
  3: 'Nota de crédito A',
  8: 'Nota de crédito B',
  13: 'Nota de crédito C',
};
const AVISO_SIMULADO = 'COMPROBANTE SIMULADO - SIN VALIDEZ FISCAL';

const numeroComprobante = (c) =>
  `${String(c.punto_venta).padStart(4, '0')}-${String(c.numero ?? 0).padStart(8, '0')}`;

function svgQr(texto) {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  return qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
}

/** Comprobante fiscal autorizado de la venta (si existe). */
const facturaDe = (venta) =>
  venta.comprobantes?.find((c) => c.clase === 'factura' && c.estado === 'autorizado') ?? null;

/** HTML del ticket de una venta. */
export function htmlTicket(venta) {
  const conf = estado.configuracion;
  const c = conf.comercio;
  const t = conf.ticket;
  const factura = facturaDe(venta);
  const efectivo = venta.pagos.filter((p) => p.es_efectivo);
  const vuelto = efectivo.reduce((s, p) => s + (p.vuelto ?? 0), 0);
  return html`<div class="ticket ${t.ancho === 58 ? 't58' : ''}">
    ${t.mostrar_logo && c.logo ? html`<img class="logo" src="${c.logo}" alt="" />` : ''}
    <div class="centro"><strong>${c.nombre}</strong></div>
    ${c.direccion ? html`<div class="centro">${c.direccion}</div>` : ''}
    ${c.telefono ? html`<div class="centro">Tel. ${c.telefono}</div>` : ''}
    ${c.cuit ? html`<div class="centro">CUIT ${c.cuit}</div>` : ''}
    ${t.encabezado ? html`<div class="centro">${t.encabezado}</div>` : ''}
    <div class="linea"></div>
    ${
      factura
        ? html`<div class="centro">
            <strong>${NOMBRES[factura.tipo_comprobante]} N° ${numeroComprobante(factura)}</strong>
          </div>`
        : html`<div class="centro">COMPROBANTE NO VÁLIDO COMO FACTURA</div>`
    }
    <div class="fila"><span>Venta N° ${venta.id}</span><span>${fechaHora(venta.fecha)}</span></div>
    ${venta.estado === 'anulada' ? html`<div class="simulado">VENTA ANULADA</div>` : ''}
    <div class="linea"></div>
    ${venta.items.map(
      (it) =>
        html`<div>${it.descripcion}</div>
          <div class="fila">
            <span
              >${it.producto_id ? html`${cantidad(it.cantidad, it.unidad)} x ${pesos(it.precio_unitario)}` : ''}</span
            ><span>${pesos(it.importe)}</span>
          </div>`,
    )}
    <div class="linea"></div>
    ${
      venta.descuento_monto
        ? html`<div class="fila"><span>Subtotal</span><span>${pesos(venta.subtotal)}</span></div>
            <div class="fila"><span>Descuento</span><span>-${pesos(venta.descuento_monto)}</span></div>`
        : ''
    }
    <div class="fila total"><span>TOTAL</span><span>${pesos(venta.total)}</span></div>
    <div class="linea"></div>
    ${venta.pagos.map((p) => html`<div class="fila"><span>${p.medio}</span><span>${pesos(p.recibido ?? p.monto)}</span></div>`)}
    ${vuelto ? html`<div class="fila"><span>Su vuelto</span><span>${pesos(vuelto)}</span></div>` : ''}
    ${
      factura
        ? html`<div class="linea"></div>
            ${factura.simulado ? html`<div class="simulado">${AVISO_SIMULADO}</div>` : ''}
            <div class="fila"><span>CAE</span><span>${factura.cae}</span></div>
            <div class="fila"><span>Vto. CAE</span><span>${fechaHora(factura.cae_vencimiento)}</span></div>
            ${factura.qr_datos ? html`<div class="qr">${crudo(svgQr(factura.qr_datos))}</div>` : ''}`
        : ''
    }
    ${
      t.pie
        ? html`<div class="linea"></div>
            <div class="centro">${t.pie}</div>`
        : ''
    }
  </div>`;
}

function imprimirHtml(contenido) {
  const zona = document.getElementById('zona-impresion');
  zona.innerHTML = String(contenido);
  // Espera a que carguen imágenes (logo) antes de imprimir.
  const imagenes = [...zona.querySelectorAll('img')].filter((i) => !i.complete);
  return Promise.all(
    imagenes.map((i) => new Promise((r) => i.addEventListener('load', r, { once: true }))),
  ).then(() => {
    window.print();
  });
}

export const imprimirTicket = (venta) => imprimirHtml(htmlTicket(venta));

/** Ticket en PDF (ancho igual al de la térmica). */
export async function pdfTicket(venta) {
  await cargarScript('/vendor/jspdf.umd.min.js');
  const conf = estado.configuracion;
  const ancho = conf.ticket.ancho;
  const lineas = [];
  const factura = facturaDe(venta);
  const centro = (t) => lineas.push({ t, a: 'center' });
  const fila = (izq, der) => lineas.push({ izq, der });
  const sep = () => lineas.push({ sep: true });
  centro(conf.comercio.nombre);
  if (conf.comercio.direccion) centro(conf.comercio.direccion);
  if (conf.comercio.cuit) centro(`CUIT ${conf.comercio.cuit}`);
  sep();
  centro(
    factura
      ? `${NOMBRES[factura.tipo_comprobante]} N° ${numeroComprobante(factura)}`
      : 'COMPROBANTE NO VÁLIDO COMO FACTURA',
  );
  fila(`Venta N° ${venta.id}`, fechaHora(venta.fecha));
  if (venta.estado === 'anulada') centro('VENTA ANULADA');
  sep();
  for (const it of venta.items) {
    lineas.push({ t: it.descripcion });
    fila(
      it.producto_id ? `${cantidad(it.cantidad, it.unidad)} x ${pesos(it.precio_unitario)}` : '',
      pesos(it.importe),
    );
  }
  sep();
  if (venta.descuento_monto) {
    fila('Subtotal', pesos(venta.subtotal));
    fila('Descuento', `-${pesos(venta.descuento_monto)}`);
  }
  fila('TOTAL', pesos(venta.total));
  sep();
  for (const p of venta.pagos) fila(p.medio, pesos(p.recibido ?? p.monto));
  if (factura) {
    sep();
    if (factura.simulado) centro(AVISO_SIMULADO);
    fila('CAE', factura.cae);
    fila('Vto. CAE', fechaHora(factura.cae_vencimiento));
  }
  if (conf.ticket.pie) {
    sep();
    centro(conf.ticket.pie);
  }
  const alto = 10 + lineas.length * 4.2 + 6;
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: [ancho, alto] });
  doc.setFont('courier', 'normal');
  doc.setFontSize(ancho === 58 ? 7 : 8.5);
  let y = 8;
  const margen = 3;
  for (const l of lineas) {
    if (l.sep) doc.line(margen, y - 1.5, ancho - margen, y - 1.5);
    else if (l.a === 'center')
      doc.text(String(l.t), ancho / 2, y, { align: 'center', maxWidth: ancho - 2 * margen });
    else if (l.t !== undefined) doc.text(String(l.t), margen, y, { maxWidth: ancho - 2 * margen });
    else {
      doc.text(String(l.izq), margen, y);
      doc.text(String(l.der), ancho - margen, y, { align: 'right' });
    }
    y += 4.2;
  }
  doc.save(`ticket-venta-${venta.id}.pdf`);
}

/** Resumen de cierre de caja para imprimir. */
export function imprimirCierre(resumen) {
  const conf = estado.configuracion;
  const { caja, arqueo, totales } = resumen;
  return imprimirHtml(
    html`<div class="ticket ${conf.ticket.ancho === 58 ? 't58' : ''}">
      <div class="centro"><strong>${conf.comercio.nombre}</strong></div>
      <div class="centro">CIERRE DE CAJA N° ${caja.id}</div>
      <div class="fila"><span>Apertura</span><span>${fechaHora(caja.abierta_en)}</span></div>
      <div class="fila"><span>Cierre</span><span>${fechaHora(caja.cerrada_en)}</span></div>
      <div class="linea"></div>
      <div class="fila">
        <span>Ventas (${totales.cantidad_ventas})</span><span>${pesos(totales.ventas)}</span>
      </div>
      <div class="fila"><span>Retiros</span><span>${pesos(totales.retiros)}</span></div>
      <div class="fila"><span>Gastos</span><span>${pesos(totales.gastos)}</span></div>
      <div class="fila"><span>Pagos proveedores</span><span>${pesos(totales.pagos_proveedores)}</span></div>
      <div class="linea"></div>
      ${(arqueo ?? []).map(
        (a) =>
          html`<div><strong>${a.nombre}</strong></div>
            <div class="fila"><span>Esperado</span><span>${pesos(a.esperado)}</span></div>
            <div class="fila"><span>Contado</span><span>${pesos(a.contado)}</span></div>
            <div class="fila"><span>Diferencia</span><span>${pesos(a.diferencia)}</span></div>`,
      )}
      <div class="linea"></div>
      <div class="fila total"><span>DIFERENCIA</span><span>${pesos(caja.diferencia_total ?? 0)}</span></div>
    </div>`,
  );
}
