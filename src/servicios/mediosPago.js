import * as repo from '../repositorios/mediosPago.js';
import { ErrorNegocio, noEncontrado } from '../lib/errores.js';

export function crearServicioMediosPago(ctx) {
  const listar = ({ soloActivos = false } = {}) => repo.listar(ctx.db, soloActivos);

  function obtenerActivo(id) {
    const medio = repo.obtener(ctx.db, id);
    if (!medio) throw noEncontrado('el medio de pago');
    if (!medio.activo) throw new ErrorNegocio(`El medio de pago "${medio.nombre}" está desactivado.`);
    return medio;
  }

  function efectivo() {
    const medio = repo.efectivo(ctx.db);
    if (!medio) throw new ErrorNegocio('No existe el medio de pago Efectivo.');
    return medio;
  }

  function crear({ nombre }) {
    const limpio = String(nombre ?? '').trim();
    if (!limpio) throw new ErrorNegocio('Escribí el nombre del medio de pago.');
    const codigo =
      limpio
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'medio';
    if (repo.porCodigo(ctx.db, codigo)) throw new ErrorNegocio(`Ya existe un medio de pago "${limpio}".`);
    const orden = repo.listar(ctx.db).length + 1;
    const id = repo.insertar(ctx.db, { codigo, nombre: limpio, es_efectivo: 0, activo: 1, orden });
    return repo.obtener(ctx.db, id);
  }

  function actualizar(id, datos) {
    const actual = repo.obtener(ctx.db, id);
    if (!actual) throw noEncontrado('el medio de pago');
    const activo = datos.activo === undefined ? actual.activo : datos.activo ? 1 : 0;
    if (actual.es_efectivo && !activo)
      throw new ErrorNegocio('El efectivo no se puede desactivar: lo usa la caja.');
    const nombre = String(datos.nombre ?? actual.nombre).trim();
    if (!nombre) throw new ErrorNegocio('Escribí el nombre del medio de pago.');
    repo.actualizar(ctx.db, id, { nombre, activo, orden: datos.orden ?? actual.orden });
    return repo.obtener(ctx.db, id);
  }

  /** Activa exactamente los medios con esos códigos (el efectivo siempre queda activo). */
  function activarSolo(codigos) {
    const set = new Set(codigos);
    for (const m of repo.listar(ctx.db)) {
      repo.actualizar(ctx.db, m.id, {
        nombre: m.nombre,
        orden: m.orden,
        activo: m.es_efectivo || set.has(m.codigo) ? 1 : 0,
      });
    }
  }

  return {
    listar,
    obtenerActivo,
    efectivo,
    crear,
    actualizar,
    activarSolo,
    obtener: (id) => repo.obtener(ctx.db, id),
  };
}
