import * as repo from '../repositorios/auditoria.js';

/** Registro de acciones sensibles (anulaciones, cambios de precio, ajustes, configuración, etc.). */
export function crearServicioAuditoria(ctx) {
  function registrar(accion, { entidad = null, entidad_id = null, detalle = null } = {}) {
    repo.insertar(ctx.db, {
      fecha: ctx.ahora(),
      accion,
      entidad,
      entidad_id: entidad_id == null ? null : Number(entidad_id),
      detalle: detalle == null ? null : JSON.stringify(detalle),
    });
  }

  function listar(opciones) {
    return repo
      .listar(ctx.db, opciones)
      .map((r) => ({ ...r, detalle: r.detalle ? JSON.parse(r.detalle) : null }));
  }

  return { registrar, listar };
}
