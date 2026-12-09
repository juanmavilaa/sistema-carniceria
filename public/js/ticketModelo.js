// Contenido de los comprobantes fiscales A y B (y sus notas de crédito), sin HTML ni DOM: lo usan la pantalla, la
// impresión, el PDF y las pruebas. La Factura C (monotributo) conserva su formato de siempre en ticket.js.

export const NOMBRES = {
  1: 'Factura A',
  6: 'Factura B',
  11: 'Factura C',
  3: 'Nota de crédito A',
  8: 'Nota de crédito B',
  13: 'Nota de crédito C',
};

export const LEYENDA_LEY_27618 =
  'El crédito fiscal discriminado en el presente comprobante, sólo podrá ser computado a efectos del Régimen de Sostenimiento e Inclusión Fiscal para Pequeños Contribuyentes de la Ley Nº 27.618';
export const TITULO_TRANSPARENCIA = 'Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)';
export const AVISO_SIMULADO = 'COMPROBANTE SIMULADO - SIN VALIDEZ FISCAL';
export const AVISO_PRUEBA = 'MODO PRUEBA - SIN VALIDEZ FISCAL';

const CONDICIONES = {
  consumidor_final: 'Consumidor Final',
  monotributo: 'Responsable Monotributo',
  responsable_inscripto: 'IVA Responsable Inscripto',
  exento: 'IVA Sujeto Exento',
  no_alcanzado: 'IVA No Alcanzado',
};
const DOCUMENTOS = { CUIT: 'CUIT', DNI: 'DNI' };

const rellenar = (n, largo) => String(n ?? 0).padStart(largo, '0');
const tasaTexto = (tasa) => `${String(tasa / 100).replace('.', ',')} %`;
const formatearCuit = (c) => {
  const d = String(c ?? '').replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : d;
};
const fechaCorta = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');

/** Datos del emisor según la condición con la que se emitió ESE comprobante (una Factura C vieja sigue diciendo Monotributo). */
export function lineasEmisor(conf, comprobante) {
  const f = conf.facturacion;
  const c = conf.comercio;
  const esRI = comprobante.letra !== 'C';
  const lineas = [f.razon_social || c.nombre];
  if (f.razon_social && c.nombre && c.nombre !== f.razon_social) lineas.push(c.nombre);
  lineas.push(`CUIT ${formatearCuit(f.cuit || c.cuit)}`);
  if (f.domicilio || c.direccion) lineas.push(f.domicilio || c.direccion);
  if (f.ingresos_brutos) lineas.push(`Ing. Brutos ${f.ingresos_brutos}`);
  if (f.inicio_actividades) lineas.push(`Inicio de actividades ${fechaCorta(f.inicio_actividades)}`);
  lineas.push(esRI ? 'IVA Responsable Inscripto' : 'Responsable Monotributo');
  return lineas;
}

function lineasReceptor(comprobante) {
  const tipo = comprobante.receptor_tipo_doc;
  if (!tipo || tipo === 'CF') return ['A CONSUMIDOR FINAL'];
  const lineas = [];
  if (comprobante.receptor_nombre) lineas.push(comprobante.receptor_nombre);
  const nro = tipo === 'CUIT' ? formatearCuit(comprobante.receptor_nro_doc) : comprobante.receptor_nro_doc;
  lineas.push(`${DOCUMENTOS[tipo] ?? tipo} ${nro}`);
  const cond = CONDICIONES[comprobante.receptor_condicion_iva];
  if (cond) lineas.push(`Condición IVA: ${cond}`);
  return lineas;
}

const leer = (texto) => {
  try {
    return texto ? JSON.parse(texto) : [];
  } catch {
    return [];
  }
};

/**
 * Modelo de un comprobante A o B (factura o nota de crédito).
 * @param {{ venta: object, comprobante: object, conf: object, pesos: (centavos:number)=>string, cantidad: (n:number, unidad:string)=>string }} p
 */
export function modeloComprobante({ venta, comprobante, conf, pesos, cantidad }) {
  const esNota = comprobante.clase === 'nota_credito';
  const letra = comprobante.letra;
  const items = leer(comprobante.items_detalle);
  const lineasIva = leer(comprobante.iva_detalle);
  // Si lo facturado es menos que la venta (una parte se pagó en efectivo) no se detallan los ítems.
  const completo = esNota || comprobante.importe_total === venta.total;
  const detalle =
    completo && items.length
      ? items.map((it) => ({
          descripcion: it.descripcion,
          detalle:
            letra === 'A'
              ? `${cantidad(it.cantidad, it.unidad)} x ${pesos(it.precio_unitario_neto)}${it.tasa != null ? ` (IVA ${tasaTexto(it.tasa)})` : ''}`
              : `${cantidad(it.cantidad, it.unidad)} x ${pesos(it.precio_unitario)}`,
          importe: letra === 'A' ? it.neto : it.importe,
          importeTexto: pesos(letra === 'A' ? it.neto : it.importe),
        }))
      : [
          {
            descripcion: esNota
              ? `Nota de crédito de la venta N° ${venta.id}`
              : `Venta N° ${venta.id} (parte abonada con Postnet)`,
            detalle: '',
            importe: letra === 'A' ? comprobante.importe_neto : comprobante.importe_total,
            importeTexto: pesos(letra === 'A' ? comprobante.importe_neto : comprobante.importe_total),
          },
        ];

  const totales = [];
  if (letra === 'A') {
    totales.push({ etiqueta: 'Importe neto gravado', valor: pesos(comprobante.importe_neto) });
    for (const l of lineasIva)
      totales.push({ etiqueta: `IVA ${tasaTexto(l.tasa)}`, valor: pesos(l.importe) });
    if (comprobante.importe_exento)
      totales.push({ etiqueta: 'Importe exento', valor: pesos(comprobante.importe_exento) });
    if (comprobante.importe_no_gravado)
      totales.push({ etiqueta: 'Importe no gravado', valor: pesos(comprobante.importe_no_gravado) });
  }
  totales.push({ etiqueta: 'TOTAL', valor: pesos(comprobante.importe_total), destacado: true });

  const leyendas = [];
  if (letra === 'A' && comprobante.receptor_condicion_iva === 'monotributo') leyendas.push(LEYENDA_LEY_27618);
  const transparencia =
    letra === 'B'
      ? {
          titulo: TITULO_TRANSPARENCIA,
          filas: [
            { etiqueta: 'IVA Contenido', valor: pesos(comprobante.importe_iva) },
            { etiqueta: 'Otros Impuestos Nacionales Indirectos', valor: pesos(0) },
          ],
        }
      : null;

  const asociado = esNota
    ? venta.comprobantes?.find((c) => c.id === comprobante.comprobante_asociado_id)
    : null;
  const avisos = [];
  if (comprobante.simulado) avisos.push(AVISO_SIMULADO);
  else if (comprobante.ambiente === 'homologacion') avisos.push(AVISO_PRUEBA);

  return {
    letra,
    esNota,
    emisor: lineasEmisor(conf, comprobante),
    titulo: (
      NOMBRES[comprobante.tipo_comprobante] ?? `Comprobante ${comprobante.tipo_comprobante}`
    ).toUpperCase(),
    codigo: `Cód. ${rellenar(comprobante.tipo_comprobante, 3)}`,
    original: true,
    puntoVenta: rellenar(comprobante.punto_venta, 5),
    numero: rellenar(comprobante.numero, 8),
    fecha: fechaCorta(comprobante.fecha_emision),
    receptor: lineasReceptor(comprobante),
    asociado: asociado
      ? `Comprobante asociado: ${NOMBRES[asociado.tipo_comprobante]} ${rellenar(asociado.punto_venta, 5)}-${rellenar(asociado.numero, 8)}`
      : null,
    items: detalle,
    totales,
    transparencia,
    leyendas,
    avisos,
    cae: comprobante.cae,
    vencimientoCae: fechaCorta(comprobante.cae_vencimiento),
    qr: comprobante.qr_datos,
  };
}

/** Ticket en texto plano (para las pruebas y como ejemplo): una línea por renglón, ancho fijo. */
export function textoComprobante(m, ancho = 42) {
  const l = [];
  const centro = (t) =>
    l.push(
      String(t)
        .padStart(Math.floor((ancho + String(t).length) / 2))
        .slice(0, ancho),
    );
  const fila = (a, b) =>
    l.push(`${a}${' '.repeat(Math.max(1, ancho - String(a).length - String(b).length))}${b}`);
  const linea = () => l.push('-'.repeat(ancho));
  m.emisor.forEach(centro);
  linea();
  centro(`${m.titulo} ${m.codigo}`);
  centro('ORIGINAL');
  fila('Punto de venta', m.puntoVenta);
  fila('Comp. Nro.', m.numero);
  fila('Fecha de emisión', m.fecha);
  if (m.asociado) l.push(m.asociado);
  linea();
  m.receptor.forEach((t) => l.push(t));
  linea();
  for (const it of m.items) {
    l.push(it.descripcion);
    fila(it.detalle, it.importeTexto);
  }
  linea();
  for (const t of m.totales) fila(t.etiqueta, t.valor);
  if (m.transparencia) {
    linea();
    l.push(m.transparencia.titulo);
    for (const f of m.transparencia.filas) fila(f.etiqueta, f.valor);
  }
  for (const t of m.leyendas) {
    linea();
    l.push(t);
  }
  linea();
  m.avisos.forEach(centro);
  fila('CAE', m.cae ?? '');
  fila('Vto. CAE', m.vencimientoCae);
  return l.join('\n');
}
