import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ErrorNegocio, pinRequerido } from './lib/errores.js';
import { formatearErrorEsquema } from './rutas/esquemas.js';
import rutasSistema from './rutas/sistema.js';
import rutasProductos from './rutas/productos.js';
import rutasCaja from './rutas/caja.js';
import rutasAnulacion from './rutas/anulacion.js';
import rutasCompras from './rutas/compras.js';
import rutasBalance from './rutas/balance.js';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOST_PERMITIDO = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

/**
 * Construye la aplicación Fastify sobre un contexto ya creado.
 * @param {object} ctx contexto de crearContexto()
 * @param {{ logger?: object|boolean }} opciones
 */
export async function construirApp(ctx, { logger = false } = {}) {
  const app = Fastify({
    logger,
    // No se registra cada pedido: solo advertencias y errores (evita escrituras a disco constantes).
    disableRequestLogging: true,
    bodyLimit: 10 * 1024 * 1024,
    schemaErrorFormatter: formatearErrorEsquema,
    ajv: { customOptions: { coerceTypes: 'array', removeAdditional: false, allErrors: false } },
  });

  // Cuerpos binarios (restauración de respaldos).
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) =>
    done(null, body),
  );

  // Pedidos sin cuerpo (por ejemplo los de detener.bat) pueden llegar con cualquier tipo de contenido: se aceptan.
  app.addContentTypeParser('*', (_req, _payload, done) => done(null, undefined));

  // Seguridad: el sistema solo atiende pedidos locales y rechaza pedidos de otros sitios web (CSRF / DNS rebinding).
  app.addHook('onRequest', async (req, reply) => {
    const host = req.headers.host ?? '';
    if (!HOST_PERMITIDO.test(host)) {
      return reply.code(403).send({ error: 'Acceso no permitido.', codigo: 'HOST_NO_PERMITIDO' });
    }
    if (req.url.startsWith('/api/') && req.method !== 'GET') {
      const origen = req.headers.origin;
      if (origen && !HOST_PERMITIDO.test(origen.replace(/^https?:\/\//, ''))) {
        return reply.code(403).send({ error: 'Acceso no permitido.', codigo: 'ORIGEN_NO_PERMITIDO' });
      }
      if (req.headers['x-carniceria'] !== '1') {
        return reply.code(403).send({ error: 'Pedido no permitido.', codigo: 'CABECERA_FALTANTE' });
      }
    }
  });

  app.setErrorHandler((error, req, reply) => {
    if (error instanceof ErrorNegocio) {
      return reply
        .code(error.estado)
        .send({ error: error.message, codigo: error.codigo, datos: error.datos ?? null });
    }
    if (error.validation || error.codigo === 'VALIDACION') {
      return reply.code(400).send({ error: error.message, codigo: 'VALIDACION' });
    }
    if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return reply.code(413).send({
        error: 'El archivo o los datos enviados son demasiado grandes.',
        codigo: 'DEMASIADO_GRANDE',
      });
    }
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return reply.code(409).send({ error: 'Ya existe un registro con esos datos.', codigo: 'DUPLICADO' });
    }
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ error: error.message, codigo: 'PEDIDO_INVALIDO' });
    }
    req.log.error({ err: error }, 'Error inesperado');
    return reply.code(500).send({
      error: 'Ocurrió un error inesperado. Probá de nuevo; si sigue pasando, reiniciá el sistema.',
      codigo: 'ERROR_INTERNO',
    });
  });

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/'))
      return reply.code(404).send({ error: 'No existe esa función.', codigo: 'NO_ENCONTRADO' });
    return reply.code(404).type('text/html').send('<h1>Página no encontrada</h1>');
  });

  const token = (req) => req.headers['x-token-duenio'];
  const opciones = {
    ctx,
    autorizado: (req) => ctx.servicios.seguridad.tokenValido(token(req)),
    exigirPin: (req, motivo) => {
      if (!ctx.servicios.seguridad.tokenValido(token(req))) throw pinRequerido(motivo);
    },
  };

  await app.register(
    async (api) => {
      await api.register(rutasSistema, opciones);
      await api.register(rutasProductos, opciones);
      await api.register(rutasCaja, opciones);
      await api.register(rutasAnulacion, opciones);
      await api.register(rutasCompras, opciones);
      await api.register(rutasBalance, opciones);
    },
    { prefix: '/api' },
  );

  await app.register(fastifyStatic, {
    root: join(raiz, 'public'),
    prefix: '/',
    index: ['index.html'],
    // Las librerías grandes casi no cambian: el navegador las guarda 7 días. El resto se revalida (respuesta 304).
    cacheControl: false,
    setHeaders(res, ruta) {
      const grande = /[\\/]vendor[\\/](chart|jspdf|xlsx|qrcode)/.test(ruta);
      res.header('cache-control', grande ? 'public, max-age=604800' : 'no-cache');
    },
  });
  await app.register(fastifyStatic, {
    root: join(raiz, 'src', 'compartido'),
    prefix: '/compartido/',
    decorateReply: false,
  });

  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('x-frame-options', 'DENY');
    return payload;
  });

  return app;
}
