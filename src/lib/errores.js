/** Error de negocio con mensaje pensado para mostrarse tal cual al usuario. */
export class ErrorNegocio extends Error {
  constructor(mensaje, { codigo = 'ERROR_NEGOCIO', estado = 400, datos } = {}) {
    super(mensaje);
    this.name = 'ErrorNegocio';
    this.codigo = codigo;
    this.estado = estado;
    this.datos = datos;
  }
}

export const noEncontrado = (que) =>
  new ErrorNegocio(`No se encontró ${que}.`, { codigo: 'NO_ENCONTRADO', estado: 404 });

export const pinRequerido = (motivo = 'Esta acción necesita el PIN del dueño.') =>
  new ErrorNegocio(motivo, { codigo: 'PIN_REQUERIDO', estado: 403 });
