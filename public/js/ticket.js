// Ticket no fiscal: impresión en térmica (58/80 mm) con window.print() y descarga en PDF.
import qrcode from '/vendor/qrcode.mjs';
import { estado } from './estado.js';
import { cantidad, cargarScript, crudo, cuit, fecha, fechaHora, html, pesos } from './ui.js';
import { modeloComprobante } from './ticketModelo.js';

const NOMBRES = {
  1: 'Factura A',
  6: 'Factura B',
  11: 'Factura C',
  3: 'Nota de crédito A',
  8: 'Nota de crédito B',
  13: 'Nota de crédito C',
};
const AVISO_SIMULADO = 'COMPROBANTE SIMULADO - SIN VALIDEZ FISCAL';

function svgQr(texto) {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  return qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
}

const TIPOS_DOCUMENTO = { CUIT: 'CUIT', DNI: 'DNI', CF: '' };
const CONDICIONES_RECEPTOR = {
  consumidor_final: 'Consumidor Final',
  monotributo: 'Responsable Monotributo',
  responsable_inscripto: 'IVA Responsable Inscripto',
  exento: 'IVA Sujeto Exento',
};

/** Datos del emisor que debe llevar un comprobante electrónico (RG 1415): razón social, CUIT, domicilio, IIBB, inicio y condición IVA. */
function lineasEmisor(conf) {
  const f = conf.facturacion;
  const c = conf.comercio;
  const lineas = [f.razon_social || c.nombre];
  if (f.razon_social && c.nombre && c.nombre !== f.razon_social) lineas.push(c.nombre);
  lineas.push(`CUIT ${cuit(f.cuit || c.cuit)}`);
  if (f.domicilio || c.direccion) lineas.push(f.domicilio || c.direccion);
  if (f.ingresos_brutos) lineas.push(`Ing. Brutos ${f.ingresos_brutos}`);
  if (f.inicio_actividades) lineas.push(`Inicio de actividades ${fecha(f.inicio_actividades)}`);
  lineas.push(
    f.condicion_fiscal === 'responsable_inscripto' ? 'IVA Responsable Inscripto' : 'Responsable Monotributo',
  );
  if (c.telefono) lineas.push(`Tel. ${c.telefono}`);
  return lineas;
}

/** Datos del cliente: sin identificar se indica "A CONSUMIDOR FINAL". */
function lineasReceptor(factura) {
  if (!factura.receptor_tipo_doc || factura.receptor_tipo_doc === 'CF') return ['A CONSUMIDOR FINAL'];
  const lineas = [];
  if (factura.receptor_nombre) lineas.push(factura.receptor_nombre);
  lineas.push(
    `${TIPOS_DOCUMENTO[factura.receptor_tipo_doc] ?? factura.receptor_tipo_doc} ${factura.receptor_nro_doc}`,
  );
  const cond = CONDICIONES_RECEPTOR[factura.receptor_condicion_iva];
  if (cond) lineas.push(`Condición IVA: ${cond}`);
  return lineas;
}

const codigoComprobante = (c) => `Cód. ${String(c.tipo_comprobante).padStart(3, '0')}`;

/** Comprobante fiscal autorizado de la venta (si existe). */
const facturaDe = (venta) =>
  venta.comprobantes?.find((c) => c.clase === 'factura' && c.estado === 'autorizado') ?? null;

/** Ticket de un comprobante A o B (factura o nota de crédito): formato de la térmica, con el IVA discriminado según la letra. */
function htmlFiscal(venta, comprobante) {
  const conf = estado.configuracion;
  const c = conf.comercio;
  const t = conf.ticket;
  const m = modeloComprobante({ venta, comprobante, conf, pesos, cantidad });
  return html`<div class="ticket ${t.ancho === 58 ? 't58' : ''}">
    ${t.mostrar_logo && c.logo ? html`<img class="logo" src="${c.logo}" alt="" />` : ''}
    ${m.emisor.map((l, i) => html`<div class="centro">${i === 0 ? html`<strong>${l}</strong>` : l}</div>`)}
    <div class="linea"></div>
    <div class="centro"><strong>${m.titulo}</strong> ${m.codigo}</div>
    <div class="centro">ORIGINAL</div>
    <div class="fila"><span>Punto de venta</span><span>${m.puntoVenta}</span></div>
    <div class="fila"><span>Comp. Nro.</span><span>${m.numero}</span></div>
    <div class="fila"><span>Fecha de emisión</span><span>${m.fecha}</span></div>
    ${m.asociado ? html`<div>${m.asociado}</div>` : ''}
    <div class="linea"></div>
    ${m.receptor.map((l) => html`<div>${l}</div>`)}
    <div class="fila"><span>Venta N° ${venta.id}</span><span>${fechaHora(venta.fecha)}</span></div>
    <div class="linea"></div>
    ${m.items.map(
      (it) =>
        html`<div>${it.descripcion}</div>
          <div class="fila"><span>${it.detalle}</span><span>${it.importeTexto}</span></div>`,
    )}
    <div class="linea"></div>
    ${m.totales.map((x) => html`<div class="fila ${x.destacado ? 'total' : ''}"><span>${x.etiqueta}</span><span>${x.valor}</span></div>`)}
    ${
      m.transparencia
        ? html`<div class="linea"></div>
            <div><strong>${m.transparencia.titulo}</strong></div>
            ${m.transparencia.filas.map((x) => html`<div class="fila"><span>${x.etiqueta}</span><span>${x.valor}</span></div>`)}`
        : ''
    }
    ${m.leyendas.map(
      (l) =>
        html`<div class="linea"></div>
          <div>${l}</div>`,
    )}
    ${
      m.esNota
        ? ''
        : html`<div class="linea"></div>
            ${venta.pagos.map((p) => html`<div class="fila"><span>${p.medio}</span><span>${pesos(p.recibido ?? p.monto)}</span></div>`)}`
    }
    <div class="linea"></div>
    ${m.avisos.map((a) => html`<div class="simulado">${a}</div>`)}
    <div class="fila"><span>CAE</span><span>${m.cae}</span></div>
    <div class="fila"><span>Vto. CAE</span><span>${m.vencimientoCae}</span></div>
    ${m.qr ? html`<div class="qr">${crudo(svgQr(m.qr))}</div>` : ''}
    ${
      t.pie
        ? html`<div class="linea"></div>
            <div class="centro">${t.pie}</div>`
        : ''
    }
  </div>`;
}

/** HTML del ticket de una venta. */
export function htmlTicket(venta) {
  const conf = estado.configuracion;
  const c = conf.comercio;
  const t = conf.ticket;
  const factura = facturaDe(venta);
  // Factura A o B: formato fiscal con IVA. La Factura C (monotributo) sigue como siempre.
  if (factura && factura.letra !== 'C') return htmlFiscal(venta, factura);
  const efectivo = venta.pagos.filter((p) => p.es_efectivo);
  const vuelto = efectivo.reduce((s, p) => s + (p.vuelto ?? 0), 0);
  return html`<div class="ticket ${t.ancho === 58 ? 't58' : ''}">
    ${t.mostrar_logo && c.logo ? html`<img class="logo" src="${c.logo}" alt="" />` : ''}
    ${
      factura
        ? lineasEmisor(conf).map(
            (l, i) => html`<div class="centro">${i === 0 ? html`<strong>${l}</strong>` : l}</div>`,
          )
        : html`<div class="centro"><strong>${c.nombre}</strong></div>
            ${c.direccion ? html`<div class="centro">${c.direccion}</div>` : ''}
            ${c.telefono ? html`<div class="centro">Tel. ${c.telefono}</div>` : ''}
            ${c.cuit ? html`<div class="centro">CUIT ${c.cuit}</div>` : ''}`
    }
    ${t.encabezado ? html`<div class="centro">${t.encabezado}</div>` : ''}
    <div class="linea"></div>
    ${
      factura
        ? html`<div class="centro">
              <strong>${NOMBRES[factura.tipo_comprobante].toUpperCase()}</strong>
              ${codigoComprobante(factura)}
            </div>
            <div class="centro">ORIGINAL</div>
            <div class="fila">
              <span>Punto de venta</span><span>${String(factura.punto_venta).padStart(4, '0')}</span>
            </div>
            <div class="fila">
              <span>Comp. Nro.</span><span>${String(factura.numero ?? 0).padStart(8, '0')}</span>
            </div>
            <div class="fila"><span>Fecha de emisión</span><span>${fecha(factura.fecha_emision)}</span></div>
            <div class="linea"></div>
            ${lineasReceptor(factura).map((l) => html`<div>${l}</div>`)}`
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
            ${factura.importe_total !== venta.total ? html`<div class="fila"><span>Importe facturado</span><span>${pesos(factura.importe_total)}</span></div>` : ''}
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

/** Imprime una nota de crédito A o B de la venta. */
export const imprimirNotaCredito = (venta, nota) => imprimirHtml(htmlFiscal(venta, nota));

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
  const fiscal =
    factura && factura.letra !== 'C'
      ? modeloComprobante({ venta, comprobante: factura, conf, pesos, cantidad })
      : null;
  if (fiscal) {
    // Factura A o B: el contenido sale del mismo modelo que la pantalla y la impresión.
    fiscal.emisor.forEach(centro);
    sep();
    centro(`${fiscal.titulo} ${fiscal.codigo}`);
    centro('ORIGINAL');
    fila('Punto de venta', fiscal.puntoVenta);
    fila('Comp. Nro.', fiscal.numero);
    fila('Fecha de emisión', fiscal.fecha);
    sep();
    fiscal.receptor.forEach((l) => lineas.push({ t: l }));
    fila(`Venta N° ${venta.id}`, fechaHora(venta.fecha));
    sep();
    for (const it of fiscal.items) {
      lineas.push({ t: it.descripcion });
      fila(it.detalle, it.importeTexto);
    }
    sep();
    for (const x of fiscal.totales) fila(x.etiqueta, x.valor);
    if (fiscal.transparencia) {
      sep();
      lineas.push({ t: fiscal.transparencia.titulo });
      for (const x of fiscal.transparencia.filas) fila(x.etiqueta, x.valor);
    }
    for (const l of fiscal.leyendas) {
      sep();
      lineas.push({ t: l });
    }
    sep();
    fiscal.avisos.forEach(centro);
    fila('CAE', fiscal.cae);
    fila('Vto. CAE', fiscal.vencimientoCae);
    if (conf.ticket.pie) {
      sep();
      centro(conf.ticket.pie);
    }
  } else {
    if (factura) {
      for (const l of lineasEmisor(conf)) centro(l);
    } else {
      centro(conf.comercio.nombre);
      if (conf.comercio.direccion) centro(conf.comercio.direccion);
      if (conf.comercio.cuit) centro(`CUIT ${conf.comercio.cuit}`);
    }
    sep();
    if (factura) {
      centro(`${NOMBRES[factura.tipo_comprobante].toUpperCase()} ${codigoComprobante(factura)}`);
      centro('ORIGINAL');
      fila('Punto de venta', String(factura.punto_venta).padStart(4, '0'));
      fila('Comp. Nro.', String(factura.numero ?? 0).padStart(8, '0'));
      fila('Fecha de emisión', fecha(factura.fecha_emision));
      sep();
      for (const l of lineasReceptor(factura)) lineas.push({ t: l });
    } else {
      centro('COMPROBANTE NO VÁLIDO COMO FACTURA');
    }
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
  }
  const tamanoQr = 30;
  const conQr = Boolean(factura?.qr_datos);
  const alto = 10 + lineas.length * 4.2 + 6 + (conQr ? tamanoQr + 4 : 0);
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
  if (conQr) {
    // El QR de ARCA permite verificar el comprobante escaneándolo.
    const qr = qrcode(0, 'M');
    qr.addData(factura.qr_datos);
    qr.make();
    const modulos = qr.getModuleCount();
    const celda = tamanoQr / modulos;
    const x0 = (ancho - tamanoQr) / 2;
    doc.setFillColor(0, 0, 0);
    for (let fila = 0; fila < modulos; fila++)
      for (let col = 0; col < modulos; col++)
        if (qr.isDark(fila, col)) doc.rect(x0 + col * celda, y - 1 + fila * celda, celda, celda, 'F');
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
      ${
        resumen.fiscal?.por_tipo?.length
          ? html`<div class="linea"></div>
              <div><strong>Comprobantes emitidos</strong></div>
              ${resumen.fiscal.por_tipo.map((t) => html`<div class="fila"><span>${t.nombre} (${t.cantidad})</span><span>${pesos(t.total)}</span></div>`)}
              <div class="fila"><span>Neto</span><span>${pesos(resumen.fiscal.totales.neto)}</span></div>
              <div class="fila"><span>IVA</span><span>${pesos(resumen.fiscal.totales.iva)}</span></div>
              <div class="fila">
                <span>Total facturado</span><span>${pesos(resumen.fiscal.totales.total)}</span>
              </div>`
          : ''
      }
      <div class="linea"></div>
      ${(arqueo ?? []).map(
        (a) =>
          html`<div><strong>${a.nombre}</strong></div>
            <div class="fila"><span>Esperado</span><span>${pesos(a.esperado)}</span></div>
            <div class="fila"><span>Contado</span><span>${pesos(a.contado)}</span></div>
            <div class="fila"><span>Diferencia</span><span>${pesos(a.diferencia)}</span></div>`,
      )}
      <div class="linea"></div>
      ${(() => {
        const esperado = (arqueo ?? []).reduce((s, a) => s + a.esperado, 0);
        const contado = (arqueo ?? []).reduce((s, a) => s + a.contado, 0);
        return html`<div class="fila"><span>Total esperado</span><span>${pesos(esperado)}</span></div>
          <div class="fila"><span>Total contado</span><span>${pesos(contado)}</span></div>
          <div class="fila"><span>Fondo inicial</span><span>- ${pesos(caja.fondo_inicial)}</span></div>
          <div class="fila">
            <span>Esperado sin fondo</span><span>${pesos(esperado - caja.fondo_inicial)}</span>
          </div>
          <div class="fila">
            <span>Contado sin fondo</span><span>${pesos(contado - caja.fondo_inicial)}</span>
          </div>
          <div class="linea"></div>`;
      })()}
      <div class="fila total"><span>DIFERENCIA</span><span>${pesos(caja.diferencia_total ?? 0)}</span></div>
    </div>`,
  );
}
