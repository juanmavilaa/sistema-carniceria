import { fecha, objeto } from './esquemas.js';

export default async function rutasBalance(app, { ctx, exigirPin }) {
  const s = ctx.servicios;
  // Todo lo que muestra cuánto se gana en el negocio (ventas, gastos, ganancia) pide el PIN del dueño.
  const protegido = (req) => exigirPin(req, 'Ver el balance y la ganancia necesita el PIN del dueño.');
  app.get('/balance/semana', { schema: { querystring: objeto({ fecha }) } }, async (req) => {
    protegido(req);
    return s.balance.semana(req.query.fecha ?? ctx.hoy());
  });
  app.get('/balance/dia', { schema: { querystring: objeto({ fecha }) } }, async (req) => {
    protegido(req);
    return s.balance.dia(req.query.fecha ?? ctx.hoy());
  });
  app.get(
    '/balance/rango',
    { schema: { querystring: objeto({ desde: fecha, hasta: fecha }, ['desde', 'hasta']) } },
    async (req) => {
      protegido(req);
      return s.balance.rango(req.query.desde, req.query.hasta);
    },
  );
}
