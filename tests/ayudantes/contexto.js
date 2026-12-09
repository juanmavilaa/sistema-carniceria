import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearContexto } from '../../src/contexto.js';
import { construirApp } from '../../src/servidor.js';

/** Reloj controlable para tests. */
export function crearReloj(inicio = new Date(2026, 9, 7, 10, 0, 0)) {
  let actual = new Date(inicio);
  const reloj = () => new Date(actual);
  reloj.avanzar = (ms) => {
    actual = new Date(actual.getTime() + ms);
  };
  reloj.fijar = (fecha) => {
    actual = new Date(fecha);
  };
  return reloj;
}

/** Código de barras de anulación inicial (rige hasta que el dueño genere uno nuevo). */
export const CODIGO_ANULACION = '7798162838854';

const temporales = [];
const contextos = [];

/**
 * Crea un contexto aislado con base en memoria (o en archivo si `enArchivo`).
 * Por defecto completa el asistente con PIN 1234 y sin datos de ejemplo.
 */
export function nuevoContexto({
  enArchivo = false,
  completar = true,
  datosEjemplo = false,
  reloj,
  fabricaFacturador,
} = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'carniceria-test-'));
  temporales.push(dataDir);
  const ctx = crearContexto({
    dataDir,
    rutaBase: enArchivo ? join(dataDir, 'carniceria.db') : ':memory:',
    reloj: reloj ?? crearReloj(),
    fabricaFacturador,
  });
  contextos.push(ctx);
  if (completar) {
    ctx.servicios.asistente.completar({
      comercio: { nombre: 'Carnicería de Prueba' },
      pin: '1234',
      medios_pago: ['debito', 'credito', 'transferencia', 'qr'],
      categorias_producto: ['Vacuno', 'Cerdo'],
      categorias_gasto: ['Luz', 'Alquiler'],
      datos_ejemplo: datosEjemplo,
    });
  }
  return ctx;
}

export function limpiarTemporales() {
  for (const c of contextos.splice(0)) c.cerrar();
  for (const d of temporales.splice(0)) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      // En Windows puede quedar algún archivo bloqueado: es una carpeta temporal.
    }
  }
}

/** Producto rápido para tests (precio en pesos). */
export function crearProducto(
  ctx,
  { nombre = 'Asado', unidad = 'kg', precio = 10000, costo = null, stock = 0, ...resto } = {},
) {
  return ctx.servicios.productos.crear({
    nombre,
    unidad,
    precio: precio * 100,
    costo: costo == null ? null : costo * 100,
    stock_inicial: stock,
    ...resto,
  });
}

export const medio = (ctx, codigo) => ctx.servicios.mediosPago.listar().find((m) => m.codigo === codigo).id;

/** App Fastify + helper de pedidos con las cabeceras del frontend. */
export async function nuevaApp(opciones = {}) {
  const ctx = nuevoContexto(opciones);
  const app = await construirApp(ctx);
  let token = null;
  async function pedir(method, url, body, { conToken = false, cabeceras = {} } = {}) {
    const headers = { 'x-carniceria': '1', ...cabeceras };
    if (conToken) headers['x-token-duenio'] = token;
    const r = await app.inject({ method, url, payload: body, headers });
    let json;
    try {
      json = r.json();
    } catch {
      json = null;
    }
    return { estado: r.statusCode, json, respuesta: r };
  }
  async function autorizar(pin = '1234') {
    const r = await pedir('POST', '/api/pin/verificar', { pin });
    token = r.json.token;
    return r;
  }
  return { ctx, app, pedir, autorizar };
}
