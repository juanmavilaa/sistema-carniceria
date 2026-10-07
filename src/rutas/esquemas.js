// Fragmentos de esquemas JSON reutilizables para validar la entrada de las rutas.

export const entero = { type: 'integer' };
export const enteroPositivo = { type: 'integer', minimum: 1 };
export const centavos = { type: 'integer', minimum: 0, maximum: 1e13 };
export const centavosPositivo = { type: 'integer', minimum: 1, maximum: 1e13 };
export const texto = (max = 200) => ({ type: 'string', maxLength: max });
export const textoNulo = (max = 200) => ({ type: ['string', 'null'], maxLength: max });
export const fecha = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
export const fechaNula = { type: ['string', 'null'], pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
export const idNulo = { type: ['integer', 'null'], minimum: 1 };

export const paramsId = {
  type: 'object',
  required: ['id'],
  properties: { id: enteroPositivo },
};

export const objeto = (properties, required = [], extra = {}) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
  ...extra,
});

export const receptor = {
  type: ['object', 'null'],
  properties: {
    tipo_doc: { enum: ['CUIT', 'DNI', 'CF'] },
    nro_doc: textoNulo(11),
    nombre: textoNulo(120),
    condicion_iva: textoNulo(40),
  },
  required: ['tipo_doc'],
  additionalProperties: false,
};

export const itemVenta = {
  type: 'object',
  properties: {
    producto_id: idNulo,
    descripcion: textoNulo(80),
    unidad: { enum: ['kg', 'unidad'] },
    cantidad: { type: 'integer', minimum: 0 },
    precio_unitario: { type: 'integer' },
    importe: { type: 'integer' },
    importe_fijo: { type: ['integer', 'null'] },
    origen: { enum: ['escaneo', 'balanza', 'busqueda', 'generico'] },
    codigo_leido: textoNulo(40),
  },
};

export const descuento = {
  type: ['object', 'null'],
  properties: { tipo: { enum: ['porcentaje', 'monto'] }, valor: { type: 'integer', minimum: 0 } },
  required: ['tipo', 'valor'],
};

export const pagos = {
  type: 'array',
  maxItems: 10,
  items: objeto({ medio_pago_id: enteroPositivo, monto: { type: 'integer' } }, ['medio_pago_id', 'monto']),
};

const NOMBRES_CAMPOS = {
  precio: 'precio',
  monto: 'monto',
  fondo_inicial: 'fondo inicial',
  medio_pago_id: 'medio de pago',
  producto_id: 'producto',
  proveedor_id: 'proveedor',
  categoria_id: 'categoría',
  cantidad: 'cantidad',
  peso_total: 'peso total',
};

/** Traduce los errores de validación de esquemas a mensajes en lenguaje humano. */
export function formatearErrorEsquema(errores, contexto) {
  const e = errores[0];
  const ruta = (e.instancePath || '').split('/').filter(Boolean);
  let campo = e.params?.missingProperty ?? ruta.filter((p) => !/^\d+$/.test(p)).pop() ?? contexto;
  campo = NOMBRES_CAMPOS[campo] ?? String(campo).replace(/_/g, ' ');
  let mensaje;
  switch (e.keyword) {
    case 'required':
      mensaje = `Falta completar: ${campo}.`;
      break;
    case 'type':
      mensaje = `El dato "${campo}" tiene un formato incorrecto.`;
      break;
    case 'minimum':
    case 'exclusiveMinimum':
      mensaje = `El dato "${campo}" es demasiado chico.`;
      break;
    case 'maximum':
      mensaje = `El dato "${campo}" es demasiado grande.`;
      break;
    case 'maxLength':
      mensaje = `El dato "${campo}" es demasiado largo.`;
      break;
    case 'minLength':
      mensaje = `Falta completar: ${campo}.`;
      break;
    case 'enum':
      mensaje = `El valor de "${campo}" no es válido.`;
      break;
    case 'additionalProperties':
      mensaje = `Se envió un dato que no corresponde: ${e.params.additionalProperty}.`;
      break;
    case 'maxItems':
      mensaje = `Hay demasiados elementos en "${campo}".`;
      break;
    default:
      mensaje = `El dato "${campo}" no es válido.`;
  }
  const error = new Error(mensaje);
  error.statusCode = 400;
  error.codigo = 'VALIDACION';
  return error;
}
