import { ErrorNegocio } from '../lib/errores.js';
import { cargarCatalogoEjemplo } from '../datosEjemplo.js';
import { CATEGORIAS_GASTO_SUGERIDAS, CATEGORIAS_PRODUCTO_SUGERIDAS } from './categorias.js';

/** Asistente de primer arranque. */
export function crearServicioAsistente(ctx) {
  const completado = () => ctx.servicios.configuracion.obtener('asistente_completado') === true;

  function estado() {
    return {
      completado: completado(),
      tiene_pin: ctx.servicios.seguridad.tienePin(),
      sugerencias: {
        categorias_producto: CATEGORIAS_PRODUCTO_SUGERIDAS,
        categorias_gasto: CATEGORIAS_GASTO_SUGERIDAS,
        medios_pago: ctx.servicios.mediosPago.listar(),
      },
    };
  }

  /**
   * datos: { comercio: {...}, pin, medios_pago: [codigos], categorias_producto: [nombres],
   *          categorias_gasto: [nombres], datos_ejemplo: boolean }
   */
  function completar(datos) {
    if (completado()) throw new ErrorNegocio('La configuración inicial ya se hizo.', { estado: 409 });
    const s = ctx.servicios;
    ctx.db.transaction(() => {
      s.configuracion.guardar({ comercio: datos.comercio });
      s.seguridad.establecerPin(datos.pin);
      s.mediosPago.activarSolo(datos.medios_pago ?? []);
      for (const nombre of datos.categorias_producto ?? [])
        if (String(nombre).trim()) s.categorias.obtenerOCrear('producto', nombre);
      for (const nombre of datos.categorias_gasto ?? [])
        if (String(nombre).trim()) s.categorias.obtenerOCrear('gasto', nombre);
      if (datos.datos_ejemplo) cargarCatalogoEjemplo(ctx);
      s.configuracion.guardar({ asistente_completado: true });
      s.auditoria.registrar('asistente_completado', {
        detalle: { datos_ejemplo: Boolean(datos.datos_ejemplo) },
      });
    })();
    return estado();
  }

  return { estado, completar, completado };
}
