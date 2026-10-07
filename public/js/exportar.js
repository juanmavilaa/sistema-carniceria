// Exportación a Excel (SheetJS) y PDF (jsPDF + AutoTable), cargados solo cuando se usan.
import { estado } from './estado.js';
import { cargarScript } from './ui.js';

/** hojas: [{ nombre, filas: [objeto, ...] }] */
export async function exportarExcel(nombreArchivo, hojas) {
  await cargarScript('/vendor/xlsx.full.min.js');
  const libro = window.XLSX.utils.book_new();
  for (const h of hojas) {
    const hoja = window.XLSX.utils.json_to_sheet(h.filas.length ? h.filas : [{ '': 'Sin datos' }]);
    const columnas = Object.keys(h.filas[0] ?? { '': '' });
    hoja['!cols'] = columnas.map((c) => ({
      wch: Math.min(40, Math.max(10, c.length + 2, ...h.filas.map((f) => String(f[c] ?? '').length + 1))),
    }));
    window.XLSX.utils.book_append_sheet(libro, hoja, h.nombre.slice(0, 31));
  }
  window.XLSX.writeFile(libro, nombreArchivo);
}

/** Lee una planilla (xlsx, xls o csv) y devuelve las filas de la primera hoja como objetos. */
export async function leerPlanilla(archivo) {
  await cargarScript('/vendor/xlsx.full.min.js');
  const buffer = await archivo.arrayBuffer();
  const libro = window.XLSX.read(buffer, { type: 'array', raw: false, codepage: 65001 });
  const hoja = libro.Sheets[libro.SheetNames[0]];
  return window.XLSX.utils.sheet_to_json(hoja, { defval: '', raw: true });
}

/**
 * Exporta un informe a PDF.
 * secciones: [{ titulo, columnas: [texto], filas: [[valor, ...]], alinearDerecha?: [indices] }] o { texto }
 */
export async function exportarPdf(nombreArchivo, { titulo, subtitulo, secciones }) {
  await cargarScript('/vendor/jspdf.umd.min.js');
  await cargarScript('/vendor/jspdf.plugin.autotable.min.js');
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  const acento = estado.configuracion?.apariencia?.color_acento ?? '#b4232a';
  const rgb = [1, 3, 5].map((i) => parseInt(acento.slice(i, i + 2), 16));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(estado.configuracion?.comercio?.nombre ?? 'Carnicería', 14, 16);
  doc.setFontSize(13);
  doc.text(titulo, 14, 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  if (subtitulo) doc.text(subtitulo, 14, 30);
  let y = 36;
  for (const s of secciones) {
    if (s.texto) {
      doc.setFontSize(10);
      doc.text(s.texto, 14, y, { maxWidth: 180 });
      y += 8;
      continue;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    if (y > 270) {
      doc.addPage();
      y = 16;
    }
    doc.text(s.titulo, 14, y);
    doc.setFont('helvetica', 'normal');
    const derecha = Object.fromEntries((s.alinearDerecha ?? []).map((i) => [i, { halign: 'right' }]));
    window.autoTable(doc, {
      startY: y + 2,
      head: [s.columnas],
      body: s.filas,
      styles: { fontSize: 9, cellPadding: 1.8 },
      headStyles: { fillColor: rgb, textColor: 255 },
      columnStyles: derecha,
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 10;
  }
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.text(`Página ${i} de ${paginas} · Generado ${new Date().toLocaleString('es-AR')}`, 14, 290);
  }
  doc.save(nombreArchivo);
}
