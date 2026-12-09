import { createReadStream } from 'node:fs';
import { hostname } from 'node:os';
import { ErrorNegocio } from '../lib/errores.js';
import { enteroPositivo, fecha, objeto, paramsId, texto, textoNulo } from './esquemas.js';

/** Rutas generales: salud, asistente, PIN, configuración, categorías, medios de pago, balanza, facturación, respaldos. */
export default async function rutasSistema(app, { ctx, autorizado, exigirPin }) {
  const s = ctx.servicios;

  app.get('/salud', async () => ({ ok: true, nombre: 'sistema-carniceria', hora: ctx.ahora() }));

  /** Todo lo que el frontend necesita al arrancar. */
  app.get('/inicio', async () => ({
    asistente_completado: s.asistente.completado(),
    configuracion: s.configuracion.obtenerTodo(),
    medios_pago: s.mediosPago.listar(),
    categorias_producto: s.categorias.listar('producto'),
    categorias_gasto: s.categorias.listar('gasto'),
    caja: s.caja.abierta(),
    hoy: ctx.hoy(),
  }));

  // ------------------------------------------------------------------ Asistente
  app.get('/asistente', async () => s.asistente.estado());
  app.post(
    '/asistente',
    {
      schema: {
        body: objeto(
          {
            comercio: {
              type: 'object',
              properties: {
                nombre: texto(80),
                cuit: texto(20),
                direccion: texto(120),
                telefono: texto(40),
                logo: textoNulo(400000),
              },
              required: ['nombre'],
            },
            pin: { type: 'string', pattern: '^\\d{4,8}$' },
            medios_pago: { type: 'array', items: texto(40) },
            categorias_producto: { type: 'array', items: texto(60), maxItems: 50 },
            categorias_gasto: { type: 'array', items: texto(60), maxItems: 50 },
            datos_ejemplo: { type: 'boolean' },
          },
          ['comercio', 'pin'],
        ),
      },
    },
    async (req) => s.asistente.completar(req.body),
  );

  // ------------------------------------------------------------------------ PIN
  app.post('/pin/verificar', { schema: { body: objeto({ pin: texto(8) }, ['pin']) } }, async (req) =>
    s.seguridad.autorizar(req.body.pin),
  );
  app.post(
    '/pin/cambiar',
    {
      schema: {
        body: objeto({ actual: texto(8), nuevo: { type: 'string', pattern: '^\\d{4,8}$' } }, [
          'actual',
          'nuevo',
        ]),
      },
    },
    async (req) => {
      s.seguridad.cambiarPin(req.body.actual, req.body.nuevo);
      return { ok: true };
    },
  );
  app.post('/pin/salir', async (req) => {
    s.seguridad.revocar(req.headers['x-token-duenio']);
    return { ok: true };
  });
  app.get('/pin/estado', async (req) => ({ autorizado: autorizado(req) }));

  // ------------------------------------------------------------- Configuración
  app.get('/configuracion', async () => s.configuracion.obtenerTodo());
  app.put('/configuracion', { schema: { body: { type: 'object', maxProperties: 20 } } }, async (req) => {
    exigirPin(req, 'Cambiar la configuración necesita el PIN del dueño.');
    // El modo fiscal (Monotributo / Responsable Inscripto) solo cambia con la activación guiada, que hace las comprobaciones y el backup.
    if (req.body.facturacion) {
      const actual = s.configuracion.obtener('facturacion');
      for (const k of ['condicion_fiscal', 'ri_activado_en', 'ri_activado_por']) {
        if (k in req.body.facturacion && req.body.facturacion[k] !== actual[k])
          throw new ErrorNegocio(
            'El modo fiscal se cambia con el botón "Activar Responsable Inscripto" (Configuración › Facturación).',
            { estado: 409 },
          );
      }
    }
    const resultado = s.configuracion.guardar(req.body);
    s.auditoria.registrar('configuracion_cambiada', { detalle: { claves: Object.keys(req.body) } });
    return resultado;
  });
  app.get('/auditoria', async (req) => {
    exigirPin(req, 'Ver el registro de acciones necesita el PIN del dueño.');
    return s.auditoria.listar({ limite: 300 });
  });

  // ---------------------------------------------------------------- Categorías
  app.get(
    '/categorias',
    { schema: { querystring: objeto({ tipo: { enum: ['producto', 'gasto'] } }, ['tipo']) } },
    async (req) => s.categorias.listar(req.query.tipo),
  );
  app.post(
    '/categorias',
    {
      schema: {
        body: objeto(
          { nombre: texto(60), tipo: { enum: ['producto', 'gasto'] }, orden: { type: 'integer' } },
          ['nombre', 'tipo'],
        ),
      },
    },
    async (req, reply) => {
      exigirPin(req);
      reply.code(201);
      return s.categorias.crear(req.body);
    },
  );
  app.put(
    '/categorias/:id',
    {
      schema: {
        params: paramsId,
        body: objeto({ nombre: texto(60), orden: { type: 'integer' }, activo: { type: 'boolean' } }),
      },
    },
    async (req) => {
      exigirPin(req);
      return s.categorias.actualizar(req.params.id, req.body);
    },
  );
  app.delete('/categorias/:id', { schema: { params: paramsId } }, async (req) => {
    exigirPin(req);
    return s.categorias.eliminar(req.params.id);
  });

  // ------------------------------------------------------------ Medios de pago
  app.get('/medios-pago', async () => s.mediosPago.listar());
  app.post(
    '/medios-pago',
    { schema: { body: objeto({ nombre: texto(40) }, ['nombre']) } },
    async (req, reply) => {
      exigirPin(req);
      reply.code(201);
      return s.mediosPago.crear(req.body);
    },
  );
  app.put(
    '/medios-pago/:id',
    {
      schema: {
        params: paramsId,
        body: objeto({ nombre: texto(40), activo: { type: 'boolean' }, orden: { type: 'integer' } }),
      },
    },
    async (req) => {
      exigirPin(req);
      return s.mediosPago.actualizar(req.params.id, req.body);
    },
  );

  // ------------------------------------------------------------------- Balanza
  app.get('/balanza/presets', async () => s.balanza.presets());
  app.post(
    '/balanza/probar',
    { schema: { body: objeto({ codigo: texto(30), formato: { type: ['object', 'null'] } }, ['codigo']) } },
    async (req) => s.balanza.probar(req.body.codigo, req.body.formato ?? null),
  );

  // -------------------------------------------------------------- Facturación
  app.get('/facturacion/estado', async () => s.facturacion.estado());
  app.get('/facturacion/pendientes', async () => s.facturacion.pendientes());
  app.post('/facturacion/reintentar', async () => s.facturacion.reintentarPendientes());
  app.post('/facturacion/diagnostico', async () => s.facturacion.diagnostico());
  app.get('/facturacion/activacion', async (req) => {
    exigirPin(req, 'Ver las comprobaciones de activación necesita el PIN del dueño.');
    return s.facturacion.verificarActivacion();
  });
  app.post(
    '/facturacion/activar-ri',
    { schema: { body: objeto({ confirmacion: texto(60) }, ['confirmacion']) } },
    async (req) => {
      exigirPin(req, 'Activar el modo Responsable Inscripto necesita el PIN del dueño.');
      return s.facturacion.activarRI({ confirmacion: req.body.confirmacion, usuario: hostname() });
    },
  );
  app.get('/ventas/:id/acreditables', { schema: { params: paramsId } }, async (req) =>
    s.facturacion.itemsAcreditables(req.params.id),
  );
  app.post(
    '/ventas/:id/nota-credito',
    {
      schema: {
        params: paramsId,
        body: objeto({
          items: { type: 'array', items: { type: 'integer', minimum: 0 }, minItems: 1, maxItems: 300 },
        }),
      },
    },
    async (req) => {
      exigirPin(req, 'Emitir una nota de crédito necesita el PIN del dueño.');
      const id = await s.facturacion.emitirNotaCredito(req.params.id, { items: req.body?.items ?? null });
      return { ok: true, comprobante_id: id, venta: s.ventas.obtener(req.params.id) };
    },
  );
  app.get(
    '/facturacion/libro-iva',
    {
      schema: {
        querystring: objeto({ mes: texto(7), pv: enteroPositivo, formato: { enum: ['json', 'csv'] } }, [
          'mes',
        ]),
      },
    },
    async (req, reply) => {
      const filas = s.fiscal.libroIva({ mes: req.query.mes, puntoVenta: req.query.pv ?? null });
      if (req.query.formato !== 'csv') return filas;
      reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="libro-iva-ventas-${req.query.mes}.csv"`);
      return s.fiscal.libroIvaCsv(filas);
    },
  );
  app.get(
    '/fiscal/resumen',
    { schema: { querystring: objeto({ desde: fecha, hasta: fecha }, ['desde', 'hasta']) } },
    async (req) => {
      exigirPin(req, 'Ver el resumen de facturación necesita el PIN del dueño.');
      return s.fiscal.resumen(`${req.query.desde} 00:00:00`, `${req.query.hasta} 23:59:60`);
    },
  );

  // ------------------------------------------------------------------ Clientes (Factura A)
  const cuerpoCliente = {
    cuit: texto(15),
    razon_social: texto(120),
    condicion_iva: { enum: ['responsable_inscripto', 'monotributo'] },
    domicilio: textoNulo(200),
    email: textoNulo(120),
  };
  app.get(
    '/clientes',
    { schema: { querystring: objeto({ q: { type: 'string', maxLength: 60 } }) } },
    async (req) => s.clientes.buscar(req.query.q ?? ''),
  );
  app.post(
    '/clientes',
    { schema: { body: objeto(cuerpoCliente, ['cuit', 'razon_social', 'condicion_iva']) } },
    async (req, reply) => {
      reply.code(201);
      return s.clientes.crear(req.body);
    },
  );
  app.put(
    '/clientes/:id',
    { schema: { params: paramsId, body: objeto({ ...cuerpoCliente, activo: { type: 'boolean' } }) } },
    async (req) => s.clientes.actualizar(req.params.id, req.body),
  );
  app.post(
    '/facturacion/archivo',
    {
      schema: {
        body: objeto({ tipo: { enum: ['certificado', 'clave'] }, contenido: texto(20000) }, [
          'tipo',
          'contenido',
        ]),
      },
    },
    async (req) => {
      exigirPin(req, 'Cargar el certificado necesita el PIN del dueño.');
      return s.facturacion.guardarArchivo(req.body.tipo, req.body.contenido);
    },
  );

  // ----------------------------------------------------------------- Respaldos
  app.get('/respaldos', async () => ({ carpeta: s.respaldos.carpeta(), respaldos: s.respaldos.listar() }));
  app.post('/respaldos', async (req, reply) => {
    exigirPin(req, 'Hacer un respaldo manual necesita el PIN del dueño.');
    reply.code(201);
    return s.respaldos.crearSincronico('manual');
  });
  app.get(
    '/respaldos/:archivo/descargar',
    { schema: { params: objeto({ archivo: texto(80) }, ['archivo']) } },
    async (req, reply) => {
      exigirPin(req, 'Descargar un respaldo necesita el PIN del dueño.');
      const ruta = s.respaldos.rutaDe(req.params.archivo);
      reply.header('content-disposition', `attachment; filename="${req.params.archivo}"`);
      reply.type('application/octet-stream');
      return reply.send(createReadStream(ruta));
    },
  );
  app.post(
    '/respaldos/restaurar',
    { schema: { body: objeto({ archivo: texto(80) }, ['archivo']) } },
    async (req) => s.respaldos.restaurar({ archivo: req.body.archivo }, { autorizado: autorizado(req) }),
  );
  app.post('/respaldos/restaurar-archivo', { bodyLimit: 1024 * 1024 * 1024 }, async (req) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      const e = new Error('Elegí el archivo de respaldo a restaurar.');
      e.statusCode = 400;
      throw e;
    }
    return s.respaldos.restaurar({ contenido: req.body }, { autorizado: autorizado(req) });
  });

  // ------------------------------------------------------------------- Sistema
  app.post('/sistema/apagar', async () => {
    // ctx.apagar lo define el punto de entrada (src/index.js); en pruebas no existe.
    if (ctx.apagar) setTimeout(() => ctx.apagar(), 200);
    return { ok: true, mensaje: 'El sistema se está cerrando.' };
  });

  // Integridad (diagnóstico)
  app.get('/sistema/integridad', async () => ({
    stock: s.stock.verificarIntegridad(),
    caja: s.caja.abierta() ? s.caja.verificarIntegridad(s.caja.abierta().id) : null,
  }));
}
