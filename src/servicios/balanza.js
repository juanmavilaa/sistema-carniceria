import { interpretarEtiqueta, validarFormato } from '../balanza/parser.js';
import { PRESETS_BALANZA } from '../balanza/presets.js';
import { importeItem, gramosDesdeImporte } from '../compartido/calculos.js';

/** Pantalla "Probar etiqueta": muestra cómo se interpreta un código con el formato actual o uno de prueba. */
export function crearServicioBalanza(ctx) {
  const presets = () => PRESETS_BALANZA;

  function probar(codigo, formatoPrueba = null) {
    const config = ctx.servicios.configuracion.obtener('balanza');
    const formato = formatoPrueba ?? config.formato;
    const etiqueta = interpretarEtiqueta(codigo, formato);
    const resultado = {
      etiqueta,
      formato,
      errores_formato: validarFormato(formato),
      producto: null,
      importe: null,
      gramos: null,
      advertencias: [],
    };
    if (!etiqueta.coincide) {
      const comun = ctx.servicios.productos.porCodigoBarras(String(codigo).trim());
      resultado.codigo_comun = comun ? { id: comun.id, nombre: comun.nombre } : null;
      return resultado;
    }
    const producto = ctx.servicios.productos.porPlu(etiqueta.plu);
    if (!producto) {
      resultado.advertencias.push(`Ningún producto tiene el PLU ${etiqueta.plu}.`);
      return resultado;
    }
    resultado.producto = {
      id: producto.id,
      nombre: producto.nombre,
      precio: producto.precio,
      unidad: producto.unidad,
    };
    if (etiqueta.gramos != null) {
      resultado.gramos = etiqueta.gramos;
      resultado.importe = importeItem(producto.precio, etiqueta.gramos, 'kg');
      resultado.advertencias.push(
        'El importe se calcula con el precio del sistema y puede diferir del impreso por la balanza.',
      );
    } else if (etiqueta.importe != null) {
      resultado.importe = etiqueta.importe;
      resultado.gramos = gramosDesdeImporte(etiqueta.importe, producto.precio);
      resultado.advertencias.push('El peso se calcula con el precio del sistema y puede diferir del real.');
    }
    if (!config.habilitada)
      resultado.advertencias.push('La lectura de etiquetas de balanza está deshabilitada en la caja.');
    return resultado;
  }

  return { presets, probar };
}
