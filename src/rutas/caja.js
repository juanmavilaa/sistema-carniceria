import {
  centavos,
  centavosPositivo,
  descuento,
  enteroPositivo,
  fecha,
  itemVenta,
  objeto,
  pagos,
  paramsId,
  receptor,
  texto,
  textoNulo,
} from './esquemas.js';

const cuerpoVenta = {
  type: 'object',
  properties: {
    items: { type: 'array', items: itemVenta, minItems: 1, maxItems: 300 },
    descuento,
    pagos,
    receptor,
    suspendida_id: { type: ['integer', 'null'] },
  },
  required: ['items'],
};

/** Caja, ventas y ventas suspendidas. */
export default async function rutasCaja(app, { ctx, autorizado, exigirPin }) {
  const s = ctx.servicios;

  app.get('/caja', async () => {
    const caja = s.caja.abierta();
    return caja ? s.caja.resumen(caja.id) : { caja: null };
  });
  app.post(
    '/caja/abrir',
    {
      schema: { body: objeto({ fondo_inicial: centavos, observaciones: textoNulo(300) }, ['fondo_inicial']) },
    },
    async (req, reply) => {
      reply.code(201);
      return s.caja.abrir(req.body);
    },
  );
  app.post(
    '/caja/movimientos',
    {
      schema: {
        body: objeto({ tipo: { enum: ['ingreso', 'retiro'] }, monto: centavosPositivo, motivo: texto(200) }, [
          'tipo',
          'monto',
          'motivo',
        ]),
      },
    },
    async (req, reply) => {
      reply.code(201);
      return s.caja.movimientoManual(req.body);
    },
  );
  app.post(
    '/caja/cerrar',
    {
      schema: {
        body: objeto(
          {
            contados: {
              type: 'array',
              items: objeto({ medio_pago_id: enteroPositivo, contado: { type: 'integer' } }, [
                'medio_pago_id',
                'contado',
              ]),
            },
            observaciones: textoNulo(500),
          },
          ['contados'],
        ),
      },
    },
    async (req) => s.caja.cerrar(req.body),
  );
  app.get(
    '/caja/historial',
    {
      schema: {
        querystring: objeto({
          limite: { type: 'integer', minimum: 1, maximum: 500 },
          desde: { type: 'integer', minimum: 0 },
        }),
      },
    },
    async (req) => {
      // Las cajas anteriores solo se ven con el PIN del dueño (el mismo de Configuración).
      exigirPin(req, 'Ver las cajas anteriores necesita el PIN del dueño.');
      return s.caja.historial(req.query);
    },
  );
  app.get('/caja/:id', { schema: { params: paramsId } }, async (req) => {
    exigirPin(req, 'Ver el detalle de una caja anterior necesita el PIN del dueño.');
    return s.caja.resumen(req.params.id);
  });

  // Ventas
  app.get(
    '/ventas/codigo/:codigo',
    { schema: { params: objeto({ codigo: texto(40) }, ['codigo']) } },
    async (req) => s.ventas.resolverCodigo(req.params.codigo),
  );
  app.post('/ventas/calcular', { schema: { body: cuerpoVenta } }, async (req) => s.ventas.calcular(req.body));
  app.post(
    '/ventas',
    { schema: { body: { ...cuerpoVenta, required: ['items', 'pagos'] } } },
    async (req, reply) => {
      reply.code(201);
      return s.ventas.cobrar(req.body, { autorizado: autorizado(req) });
    },
  );
  app.get(
    '/ventas',
    {
      schema: {
        querystring: objeto({
          fecha,
          desde: fecha,
          hasta: fecha,
          caja_id: enteroPositivo,
          estado: { enum: ['completada', 'anulada'] },
          limite: { type: 'integer', minimum: 1, maximum: 1000 },
        }),
      },
    },
    async (req) => {
      const q = { ...req.query };
      if (q.desde) q.desde = `${q.desde} 00:00:00`;
      if (q.hasta) q.hasta = `${q.hasta} 23:59:60`;
      return s.ventas.listar(q);
    },
  );
  app.get('/ventas/:id', { schema: { params: paramsId } }, async (req) => s.ventas.obtener(req.params.id));
  app.post(
    '/ventas/:id/anular',
    { schema: { params: paramsId, body: objeto({ motivo: texto(200), codigo: textoNulo(80) }, ['motivo']) } },
    async (req) => s.ventas.anular(req.params.id, req.body, { autorizado: autorizado(req) }),
  );
  app.post(
    '/ventas/:id/cambiar-pago',
    {
      schema: {
        params: paramsId,
        body: objeto({ medio_pago_id: enteroPositivo, venta_pago_id: { type: ['integer', 'null'] } }, [
          'medio_pago_id',
        ]),
      },
    },
    async (req) => s.ventas.cambiarMedioPago(req.params.id, req.body),
  );
  app.post(
    '/ventas/:id/facturar',
    { schema: { params: paramsId, body: objeto({ receptor }) } },
    async (req) => s.facturacion.facturarVenta(req.params.id, req.body?.receptor ?? null),
  );

  // Suspendidas
  app.get('/ventas-suspendidas', async () => s.ventas.suspendidas());
  app.post(
    '/ventas-suspendidas',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            items: { type: 'array', items: itemVenta, minItems: 1, maxItems: 300 },
            descuento,
            descripcion: textoNulo(60),
          },
          required: ['items'],
        },
      },
    },
    async (req, reply) => {
      reply.code(201);
      return s.ventas.suspender(req.body);
    },
  );
  app.post('/ventas-suspendidas/:id/retomar', { schema: { params: paramsId } }, async (req) =>
    s.ventas.retomar(req.params.id),
  );
  app.delete('/ventas-suspendidas/:id', { schema: { params: paramsId } }, async (req) => {
    s.ventas.descartarSuspendida(req.params.id);
    return { ok: true };
  });
}
