import * as repo from '../repositorios/categorias.js';
import { ErrorNegocio, noEncontrado } from '../lib/errores.js';

export const CATEGORIAS_PRODUCTO_SUGERIDAS = ['Vacuno', 'Cerdo', 'Pollo', 'Achuras', 'Embutidos', 'Almacén'];
export const CATEGORIAS_GASTO_SUGERIDAS = [
  'Alquiler',
  'Luz',
  'Gas',
  'Agua',
  'Sueldos',
  'Impuestos',
  'Insumos',
  'Mantenimiento',
  'Otros',
];

export function crearServicioCategorias(ctx) {
  const validarTipo = (tipo) => {
    if (!['producto', 'gasto'].includes(tipo)) throw new ErrorNegocio('El tipo de categoría no es válido.');
  };

  function listar(tipo, { soloActivas = false } = {}) {
    validarTipo(tipo);
    return repo.listar(ctx.db, tipo, soloActivas);
  }

  function crear({ nombre, tipo, orden = 0 }) {
    validarTipo(tipo);
    const limpio = String(nombre ?? '').trim();
    if (!limpio) throw new ErrorNegocio('Escribí el nombre de la categoría.');
    if (repo.porNombre(ctx.db, tipo, limpio)) throw new ErrorNegocio(`Ya existe la categoría "${limpio}".`);
    const id = repo.insertar(ctx.db, { nombre: limpio, tipo, orden, activo: 1 });
    return repo.obtener(ctx.db, id);
  }

  /** Devuelve la categoría con ese nombre, creándola si no existe. */
  function obtenerOCrear(tipo, nombre) {
    return repo.porNombre(ctx.db, tipo, String(nombre).trim()) ?? crear({ tipo, nombre });
  }

  function actualizar(id, datos) {
    const actual = repo.obtener(ctx.db, id);
    if (!actual) throw noEncontrado('la categoría');
    const nombre = String(datos.nombre ?? actual.nombre).trim();
    if (!nombre) throw new ErrorNegocio('Escribí el nombre de la categoría.');
    const otra = repo.porNombre(ctx.db, actual.tipo, nombre);
    if (otra && otra.id !== actual.id) throw new ErrorNegocio(`Ya existe la categoría "${nombre}".`);
    repo.actualizar(ctx.db, id, {
      nombre,
      orden: datos.orden ?? actual.orden,
      activo: datos.activo === undefined ? actual.activo : datos.activo ? 1 : 0,
    });
    return repo.obtener(ctx.db, id);
  }

  /** Elimina la categoría si no se usa; si se usa, la desactiva. */
  function eliminar(id) {
    const actual = repo.obtener(ctx.db, id);
    if (!actual) throw noEncontrado('la categoría');
    if (repo.enUso(ctx.db, id)) {
      repo.actualizar(ctx.db, id, { nombre: actual.nombre, orden: actual.orden, activo: 0 });
      return { eliminada: false, desactivada: true };
    }
    repo.eliminar(ctx.db, id);
    return { eliminada: true, desactivada: false };
  }

  return { listar, crear, obtenerOCrear, actualizar, eliminar, obtener: (id) => repo.obtener(ctx.db, id) };
}
