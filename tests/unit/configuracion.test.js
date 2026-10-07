import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { limpiarTemporales, nuevoContexto } from '../ayudantes/contexto.js';

after(limpiarTemporales);

test('configuración por defecto, guardado y validación', () => {
  const ctx = nuevoContexto({ completar: false });
  const c = ctx.servicios.configuracion;
  const todo = c.obtenerTodo();
  assert.equal(todo.comercio.nombre, 'Mi Carnicería');
  assert.equal(todo.facturacion.modo, 'deshabilitado');
  assert.equal(todo.facturacion.umbral_identificacion_b, null, 'el umbral fiscal no se hardcodea');
  assert.equal(todo.asistente_completado, false);
  assert.equal('pin_hash' in todo, false);

  const r = c.guardar({ apariencia: { color_acento: '#00AA00' }, semana_inicio: 0, ticket: { ancho: 58 } });
  assert.equal(r.apariencia.color_acento, '#00aa00');
  assert.equal(r.apariencia.tema, 'sistema', 'mezcla con lo existente');
  assert.equal(r.semana_inicio, 0);
  assert.equal(r.ticket.ancho, 58);

  const errores = [
    [{ comercio: { nombre: '' } }, /nombre del comercio/],
    [{ comercio: { nombre: 'x', logo: 'http://foo' } }, /logo/],
    [{ comercio: { nombre: 'x', cuit: 'x'.repeat(200) } }, /largo/],
    [{ ticket: { ancho: 70 } }, /58 u 80/],
    [{ ticket: { encabezado: 'x'.repeat(400) } }, /300/],
    [{ apariencia: { color_acento: 'rojo' } }, /color/],
    [{ apariencia: { tema: 'azul' } }, /tema/],
    [{ semana_inicio: 9 }, /semana/],
    [{ redondeo: { modo: 'raro' } }, /redondeo/],
    [{ redondeo: { multiplo: 0 } }, /múltiplo/],
    [{ descuentos: { limite_porcentaje: 20000 } }, /límite de descuento/],
    [{ descuentos: { limite_monto: -1 } }, /pesos/],
    [{ respaldos: { cantidad: 0 } }, /cantidad de respaldos/],
    [{ respaldos: { carpeta: 5 } }, /carpeta/],
    [{ balanza: { habilitada: 'si' } }, /balanza/],
    [{ balanza: { preset: 'nada' } }, /no existe/],
    [{ balanza: { habilitada: true, formato: { longitud: 13 } } }, /formato de etiqueta/],
    [{ facturacion: { modo: 'x' } }, /modo/],
    [{ facturacion: { condicion_fiscal: 'x' } }, /condición fiscal/],
    [{ facturacion: { cuit: '123' } }, /CUIT/],
    [{ facturacion: { punto_venta: 0 } }, /punto de venta/],
    [{ facturacion: { ambiente: 'x' } }, /ambiente/],
    [{ facturacion: { umbral_identificacion_b: -5 } }, /identificación/],
    [{ facturacion: { alicuota_iva: 20000 } }, /IVA/],
    [{ asistente_completado: 'si' }, /inválido/],
    [{ pin_hash: 'x' }, /No se puede modificar/],
    [{ inventado: 1 }, /No se puede modificar/],
  ];
  for (const [cambio, patron] of errores)
    assert.throws(() => c.guardar(cambio), patron, JSON.stringify(cambio));

  const logo = `data:image/png;base64,${Buffer.from('x').toString('base64')}`;
  assert.equal(c.guardar({ comercio: { nombre: ' La Vaca ', logo } }).comercio.nombre, 'La Vaca');
  assert.equal(
    c.guardar({ facturacion: { cuit: '30-71234567-1', punto_venta: 3, modo: 'simulado' } }).facturacion.cuit,
    '30712345671',
  );
  assert.equal(c.guardar({ balanza: { habilitada: false, formato: null } }).balanza.habilitada, false);
  assert.equal(c.guardar({ respaldos: { carpeta: 'E:\\Respaldos' } }).respaldos.carpeta, 'E:\\Respaldos');
});

test('asistente de primer arranque', () => {
  const ctx = nuevoContexto({ completar: false });
  const s = ctx.servicios;
  const est = s.asistente.estado();
  assert.equal(est.completado, false);
  assert.equal(est.tiene_pin, false);
  assert.ok(est.sugerencias.categorias_producto.includes('Vacuno'));
  assert.throws(() => s.asistente.completar({ comercio: { nombre: 'X' }, pin: '12' }), /PIN/);
  assert.equal(s.asistente.completado(), false, 'si falla no queda a medias');
  s.asistente.completar({
    comercio: { nombre: 'El Buen Corte' },
    pin: '4321',
    medios_pago: ['debito'],
    categorias_producto: ['Vacuno', ' ', 'Pollo'],
    categorias_gasto: ['Luz'],
    datos_ejemplo: true,
  });
  assert.equal(s.asistente.completado(), true);
  assert.equal(s.configuracion.obtener('comercio').nombre, 'El Buen Corte');
  assert.deepEqual(
    s.mediosPago.listar({ soloActivos: true }).map((m) => m.codigo),
    ['efectivo', 'debito'],
  );
  assert.ok(s.productos.listar().length > 40);
  assert.equal(s.mercaderia.listarPlantillas().length, 3);
  assert.ok(s.proveedores.listar().length >= 4);
  assert.throws(() => s.asistente.completar({ comercio: { nombre: 'X' }, pin: '1111' }), /ya se hizo/);
});

test('categorías y medios de pago', () => {
  const ctx = nuevoContexto();
  const { categorias, mediosPago } = ctx.servicios;
  const c = categorias.crear({ nombre: 'Embutidos', tipo: 'producto' });
  assert.throws(() => categorias.crear({ nombre: 'embutidos', tipo: 'producto' }), /Ya existe/);
  assert.throws(() => categorias.crear({ nombre: ' ', tipo: 'producto' }), /nombre/);
  assert.throws(() => categorias.listar('otra'), /tipo/);
  assert.equal(categorias.actualizar(c.id, { nombre: 'Fiambres', activo: false }).activo, 0);
  assert.throws(() => categorias.actualizar(c.id, { nombre: '' }), /nombre/);
  assert.throws(() => categorias.actualizar(c.id, { nombre: 'Vacuno' }), /Ya existe/);
  assert.throws(() => categorias.actualizar(999, {}), /No se encontró/);
  assert.deepEqual(categorias.eliminar(c.id), { eliminada: true, desactivada: false });
  assert.throws(() => categorias.eliminar(c.id), /No se encontró/);
  const vacuno = categorias.listar('producto').find((x) => x.nombre === 'Vacuno');
  ctx.servicios.productos.crear({ nombre: 'Asado', unidad: 'kg', precio: 100, categoria_id: vacuno.id });
  assert.deepEqual(categorias.eliminar(vacuno.id), { eliminada: false, desactivada: true });
  assert.equal(
    categorias.listar('producto', { soloActivas: true }).some((x) => x.id === vacuno.id),
    false,
  );

  const mp = mediosPago.crear({ nombre: 'Mercado Pago' });
  assert.equal(mp.codigo, 'mercado_pago');
  assert.throws(() => mediosPago.crear({ nombre: 'Mercado pago' }), /Ya existe/);
  assert.throws(() => mediosPago.crear({ nombre: '' }), /nombre/);
  assert.equal(mediosPago.actualizar(mp.id, { activo: false }).activo, 0);
  assert.throws(() => mediosPago.obtenerActivo(mp.id), /desactivado/);
  assert.throws(() => mediosPago.obtenerActivo(999), /No se encontró/);
  assert.throws(() => mediosPago.actualizar(mediosPago.efectivo().id, { activo: false }), /efectivo/);
  assert.throws(() => mediosPago.actualizar(mp.id, { nombre: ' ' }), /nombre/);
  assert.throws(() => mediosPago.actualizar(999, {}), /No se encontró/);
});

test('seguridad: PIN, token temporal y bloqueo por intentos', () => {
  const ctx = nuevoContexto();
  const seg = ctx.servicios.seguridad;
  assert.equal(seg.tienePin(), true);
  assert.throws(() => seg.autorizar('0000'), /no es correcto/);
  const { token } = seg.autorizar('1234');
  assert.equal(seg.tokenValido(token), true);
  assert.equal(seg.tokenValido('otro'), false);
  assert.equal(seg.tokenValido(null), false);
  seg.exigir(token);
  assert.throws(() => seg.exigir('x', 'Necesita PIN'), /Necesita PIN/);
  ctx.reloj.avanzar(6 * 60 * 1000);
  assert.equal(seg.tokenValido(token), false, 'el token vence a los 5 minutos');

  for (let i = 0; i < 5; i++) assert.throws(() => seg.autorizar('9999'));
  assert.throws(() => seg.autorizar('1234'), /Esperá/);
  ctx.reloj.avanzar(61 * 1000);
  const t2 = seg.autorizar('1234').token;
  seg.revocar(t2);
  assert.equal(seg.tokenValido(t2), false);

  assert.throws(() => seg.cambiarPin('0000', '5678'), /no es correcto/);
  assert.throws(() => seg.cambiarPin('1234', 'ab'), /PIN/);
  seg.cambiarPin('1234', '5678');
  assert.ok(seg.autorizar('5678').token);
  assert.ok(ctx.servicios.auditoria.listar().some((a) => a.accion === 'pin_cambiado'));
});

test('seguridad sin PIN configurado', () => {
  const ctx = nuevoContexto({ completar: false });
  assert.throws(() => ctx.servicios.seguridad.autorizar('1234'), /Todavía no se configuró/);
});
