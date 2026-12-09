import { centavos, enteroPositivo, idNulo, objeto, paramsId, texto, textoNulo } from './esquemas.js';

const producto = {
  nombre: texto(80),
  codigo_barras: textoNulo(32),
  plu: { type: ['integer', 'null'], minimum: 1, maximum: 999999 },
  categoria_id: idNulo,
  unidad: { enum: ['kg', 'unidad'] },
  precio: centavos,
  costo: { type: ['integer', 'null'], minimum: 0 },
  stock_minimo: { type: 'integer', minimum: 0 },
  activo: { type: 'boolean' },
  // Alícuota de IVA (id de FEParamGetTiposIva: 3, 4, 5, 6, 8, 9; 1 = no gravado, 2 = exento) y si ya fue confirmada.
  alicuota_iva: { type: 'integer', enum: [1, 2, 3, 4, 5, 6, 8, 9] },
  iva_confirmado: { type: 'boolean' },
};

const filtroPrecios = objeto(
  {
    modo: { enum: ['porcentaje', 'monto'] },
    valor: { type: 'integer', minimum: -1e12, maximum: 1e12 },
    categoria_id: idNulo,
    producto_ids: { type: 'array', items: enteroPositivo, maxItems: 5000 },
    redondear: { type: 'boolean' },
  },
  ['modo', 'valor'],
);

/** Productos, precios y stock. */
export default async function rutasProductos(app, { ctx, autorizado, exigirPin }) {
  const s = ctx.servicios;

  app.get(
    '/productos',
    {
      schema: {
        querystring: objeto({
          texto: texto(80),
          categoria_id: enteroPositivo,
          activo: { type: 'boolean' },
          limite: { type: 'integer', minimum: 1, maximum: 10000 },
        }),
      },
    },
    async (req) => s.productos.listar(req.query),
  );
  app.get(
    '/productos/buscar',
    {
      schema: {
        querystring: objeto({ q: texto(80), limite: { type: 'integer', minimum: 1, maximum: 50 } }, ['q']),
      },
    },
    async (req) => s.productos.buscar(req.query.q, req.query.limite ?? 12),
  );
  app.get('/productos/iva/resumen', async () => s.productos.resumenIva());
  app.post(
    '/productos/iva/categoria',
    {
      schema: {
        body: objeto(
          { categoria_id: idNulo, alicuota_iva: { type: 'integer', enum: [1, 2, 3, 4, 5, 6, 8, 9] } },
          ['alicuota_iva'],
        ),
      },
    },
    async (req) => {
      exigirPin(req, 'Cambiar el IVA de los productos necesita el PIN del dueño.');
      return s.productos.confirmarIvaCategoria(req.body.categoria_id ?? null, req.body.alicuota_iva);
    },
  );
  app.get('/productos/:id', { schema: { params: paramsId } }, async (req) =>
    s.productos.obtener(req.params.id),
  );
  app.get('/productos/:id/historial', { schema: { params: paramsId } }, async (req) =>
    s.productos.historialPrecios(req.params.id),
  );
  app.post(
    '/productos',
    {
      schema: {
        body: objeto({ ...producto, stock_inicial: { type: 'integer' } }, ['nombre', 'unidad', 'precio']),
      },
    },
    async (req, reply) => {
      reply.code(201);
      return s.productos.crear(req.body);
    },
  );
  app.put('/productos/:id', { schema: { params: paramsId, body: objeto(producto) } }, async (req) =>
    s.productos.actualizar(req.params.id, req.body, { autorizado: autorizado(req) }),
  );
  app.post(
    '/productos/importar',
    {
      bodyLimit: 30 * 1024 * 1024,
      schema: {
        body: objeto(
          {
            filas: { type: 'array', items: { type: 'object' }, maxItems: 10000 },
            aplicar: { type: 'boolean' },
          },
          ['filas'],
        ),
      },
    },
    async (req) =>
      s.productos.importar(req.body.filas, {
        aplicar: Boolean(req.body.aplicar),
        autorizado: autorizado(req),
      }),
  );

  // Actualización masiva de precios
  app.post('/precios/previsualizar', { schema: { body: filtroPrecios } }, async (req) =>
    s.productos.previsualizarPrecios(req.body),
  );
  app.post('/precios/aplicar', { schema: { body: filtroPrecios } }, async (req) =>
    s.productos.aplicarPrecios(req.body, { autorizado: autorizado(req) }),
  );
  app.get('/precios/lotes', async () => s.productos.lotesPrecios());

  // Stock
  app.get(
    '/stock',
    {
      schema: {
        querystring: objeto({
          texto: texto(80),
          categoria_id: enteroPositivo,
          solo_alertas: { type: 'boolean' },
        }),
      },
    },
    async (req) => s.stock.listado(req.query),
  );
  app.get('/stock/alertas', async () => s.stock.alertas());
  app.get('/stock/:id/movimientos', { schema: { params: paramsId } }, async (req) =>
    s.stock.movimientos(req.params.id),
  );
  app.post(
    '/stock/:id/ajuste',
    {
      schema: {
        params: paramsId,
        body: objeto(
          {
            tipo: { enum: ['ajuste', 'merma'] },
            cantidad: { type: 'integer' },
            stock_real: { type: 'integer' },
            motivo: texto(200),
          },
          ['tipo', 'motivo'],
        ),
      },
    },
    async (req) => {
      exigirPin(req, 'Ajustar el stock necesita el PIN del dueño.');
      return s.stock.ajustar(req.params.id, req.body);
    },
  );
}
