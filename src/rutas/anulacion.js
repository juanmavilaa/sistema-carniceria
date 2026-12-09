import { fecha, objeto, texto } from './esquemas.js';

/** Código de barras de anulación e historial de ventas anuladas. */
export default async function rutasAnulacion(app, { ctx, exigirPin }) {
  const s = ctx.servicios;

  // Lo único público: si para anular hay que escanear un código.
  app.get('/anulacion/estado', async () => s.anulacion.estadoPublico());

  // Estado del código vigente y códigos generados (sin secretos): requiere el modo dueño.
  app.get('/anulacion/detalle', async (req) => {
    exigirPin(req, 'Ver el código de anulación necesita el PIN del dueño.');
    return s.anulacion.detalle();
  });

  // Generar uno nuevo: además de estar en modo dueño, se pide el PIN actual en el momento.
  app.post(
    '/anulacion/generar',
    { schema: { body: objeto({ pin: texto(20) }, ['pin']) } },
    async (req, reply) => {
      exigirPin(req, 'Generar el código de anulación necesita el PIN del dueño.');
      const r = s.anulacion.generar(req.body.pin);
      reply.code(201);
      return r;
    },
  );

  // Historial de ventas anuladas (por fecha de anulación) e intentos fallidos.
  app.get(
    '/ventas-anuladas',
    { schema: { querystring: objeto({ desde: fecha, hasta: fecha }, ['desde', 'hasta']) } },
    async (req) => s.anulacion.listarAnuladas(req.query),
  );
}
