import { fecha, objeto } from './esquemas.js';

export default async function rutasBalance(app, { ctx }) {
  const s = ctx.servicios;
  app.get('/balance/semana', { schema: { querystring: objeto({ fecha }) } }, async (req) =>
    s.balance.semana(req.query.fecha ?? ctx.hoy()),
  );
  app.get('/balance/dia', { schema: { querystring: objeto({ fecha }) } }, async (req) =>
    s.balance.dia(req.query.fecha ?? ctx.hoy()),
  );
  app.get(
    '/balance/rango',
    { schema: { querystring: objeto({ desde: fecha, hasta: fecha }, ['desde', 'hasta']) } },
    async (req) => s.balance.rango(req.query.desde, req.query.hasta),
  );
}
