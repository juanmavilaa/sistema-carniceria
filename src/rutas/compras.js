import {
  centavosPositivo,
  enteroPositivo,
  fecha,
  fechaNula,
  idNulo,
  objeto,
  paramsId,
  texto,
  textoNulo,
} from './esquemas.js';

const compraAsociada = {
  type: ['object', 'null'],
  properties: {
    numero_comprobante: textoNulo(40),
    total: { type: ['integer', 'null'], minimum: 1 },
    detalle: textoNulo(2000),
  },
};

const plantilla = {
  nombre: texto(60),
  descripcion: textoNulo(300),
  merma: { type: 'integer', minimum: 0, maximum: 9999 },
  activo: { type: 'boolean' },
  cortes: {
    type: 'array',
    maxItems: 60,
    items: objeto(
      { producto_id: enteroPositivo, porcentaje: { type: 'integer', minimum: 1, maximum: 10000 } },
      ['producto_id', 'porcentaje'],
    ),
  },
};

const proveedor = {
  razon_social: texto(120),
  cuit: textoNulo(15),
  telefono: textoNulo(40),
  rubro: textoNulo(60),
  notas: textoNulo(1000),
  activo: { type: 'boolean' },
};

const rango = objeto({
  desde: fecha,
  hasta: fecha,
  proveedor_id: enteroPositivo,
  categoria_id: enteroPositivo,
  pendientes: { type: 'boolean' },
});

/** Mercadería (desposte e ingresos), proveedores, compras, pagos y gastos. */
export default async function rutasCompras(app, { ctx, autorizado }) {
  const s = ctx.servicios;

  // Plantillas de desposte
  app.get('/plantillas', async () => s.mercaderia.listarPlantillas());
  app.get('/plantillas/:id', { schema: { params: paramsId } }, async (req) =>
    s.mercaderia.obtenerPlantilla(req.params.id),
  );
  app.post(
    '/plantillas',
    { schema: { body: objeto(plantilla, ['nombre', 'merma', 'cortes']) } },
    async (req, reply) => {
      reply.code(201);
      return s.mercaderia.crearPlantilla(req.body);
    },
  );
  app.put('/plantillas/:id', { schema: { params: paramsId, body: objeto(plantilla) } }, async (req) =>
    s.mercaderia.actualizarPlantilla(req.params.id, req.body),
  );
  app.post(
    '/desposte/calcular',
    {
      schema: {
        body: objeto(
          {
            plantilla_id: enteroPositivo,
            peso_total: enteroPositivo,
            costo_total: { type: ['integer', 'null'], minimum: 0 },
          },
          ['plantilla_id', 'peso_total'],
        ),
      },
    },
    async (req) => s.mercaderia.calcularDesposte(req.body),
  );

  // Ingresos de mercadería
  app.get('/ingresos', { schema: { querystring: rango } }, async (req) =>
    s.mercaderia.listarIngresos(req.query),
  );
  app.get('/ingresos/:id', { schema: { params: paramsId } }, async (req) =>
    s.mercaderia.obtenerIngreso(req.params.id),
  );
  app.post(
    '/ingresos/directo',
    {
      schema: {
        body: objeto(
          {
            items: {
              type: 'array',
              minItems: 1,
              maxItems: 200,
              items: objeto(
                {
                  producto_id: enteroPositivo,
                  cantidad: { type: 'integer' },
                  costo_unitario: { type: ['integer', 'null'], minimum: 0 },
                },
                ['producto_id', 'cantidad'],
              ),
            },
            proveedor_id: idNulo,
            fecha: fechaNula,
            notas: textoNulo(500),
            compra: compraAsociada,
          },
          ['items'],
        ),
      },
    },
    async (req, reply) => {
      reply.code(201);
      return s.mercaderia.ingresoDirecto(req.body);
    },
  );
  app.post(
    '/ingresos/desposte',
    {
      schema: {
        body: objeto(
          {
            plantilla_id: enteroPositivo,
            peso_total: enteroPositivo,
            costo_total: { type: ['integer', 'null'], minimum: 0 },
            proveedor_id: idNulo,
            fecha: fechaNula,
            notas: textoNulo(500),
            cortes: {
              type: 'array',
              maxItems: 60,
              items: objeto({ producto_id: enteroPositivo, cantidad: { type: 'integer' } }, [
                'producto_id',
                'cantidad',
              ]),
            },
            compra: compraAsociada,
          },
          ['plantilla_id', 'peso_total'],
        ),
      },
    },
    async (req, reply) => {
      reply.code(201);
      return s.mercaderia.ingresoDesposte(req.body);
    },
  );

  // Proveedores
  app.get('/proveedores', async () => s.proveedores.listar());
  app.get('/proveedores/deudas', async () => s.proveedores.deudas());
  app.get('/proveedores/:id', { schema: { params: paramsId } }, async (req) =>
    s.proveedores.obtener(req.params.id),
  );
  app.get('/proveedores/:id/cuenta-corriente', { schema: { params: paramsId } }, async (req) =>
    s.proveedores.cuentaCorriente(req.params.id),
  );
  app.post('/proveedores', { schema: { body: objeto(proveedor, ['razon_social']) } }, async (req, reply) => {
    reply.code(201);
    return s.proveedores.crear(req.body);
  });
  app.put('/proveedores/:id', { schema: { params: paramsId, body: objeto(proveedor) } }, async (req) =>
    s.proveedores.actualizar(req.params.id, req.body),
  );

  // Compras
  app.get('/compras', { schema: { querystring: rango } }, async (req) => {
    const q = { ...req.query };
    if (q.hasta) q.hasta = `${q.hasta} 23:59:60`;
    return s.proveedores.listarCompras(q);
  });
  app.post(
    '/compras',
    {
      schema: {
        body: objeto(
          {
            proveedor_id: enteroPositivo,
            fecha: fechaNula,
            numero_comprobante: textoNulo(40),
            total: centavosPositivo,
            detalle: textoNulo(2000),
            ingreso_id: idNulo,
          },
          ['proveedor_id', 'total'],
        ),
      },
    },
    async (req, reply) => {
      reply.code(201);
      return s.proveedores.crearCompra(req.body);
    },
  );
  app.delete('/compras/:id', { schema: { params: paramsId } }, async (req) => {
    s.proveedores.eliminarCompra(req.params.id, { autorizado: autorizado(req) });
    return { ok: true };
  });

  // Pagos a proveedores
  app.get('/pagos-proveedores', { schema: { querystring: rango } }, async (req) => {
    const q = { ...req.query };
    if (q.hasta) q.hasta = `${q.hasta} 23:59:60`;
    return s.proveedores.listarPagos(q);
  });
  app.post(
    '/pagos-proveedores',
    {
      schema: {
        body: objeto(
          {
            proveedor_id: enteroPositivo,
            compra_id: idNulo,
            fecha: fechaNula,
            monto: centavosPositivo,
            medio_pago_id: enteroPositivo,
            notas: textoNulo(500),
            desde_caja: { type: 'boolean' },
          },
          ['proveedor_id', 'monto', 'medio_pago_id'],
        ),
      },
    },
    async (req, reply) => {
      reply.code(201);
      return s.proveedores.registrarPago(req.body);
    },
  );
  app.delete('/pagos-proveedores/:id', { schema: { params: paramsId } }, async (req) => {
    s.proveedores.eliminarPago(req.params.id, { autorizado: autorizado(req) });
    return { ok: true };
  });

  // Gastos
  app.get('/gastos', { schema: { querystring: rango } }, async (req) => s.gastos.listar(req.query));
  app.post(
    '/gastos',
    {
      schema: {
        body: objeto(
          {
            fecha: fechaNula,
            categoria_id: enteroPositivo,
            monto: centavosPositivo,
            medio_pago_id: enteroPositivo,
            nota: textoNulo(500),
            desde_caja: { type: 'boolean' },
          },
          ['categoria_id', 'monto', 'medio_pago_id'],
        ),
      },
    },
    async (req, reply) => {
      reply.code(201);
      return s.gastos.crear(req.body);
    },
  );
  app.delete('/gastos/:id', { schema: { params: paramsId } }, async (req) => {
    s.gastos.eliminar(req.params.id, { autorizado: autorizado(req) });
    return { ok: true };
  });
}
