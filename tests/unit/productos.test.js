import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { crearProducto, limpiarTemporales, nuevoContexto } from '../ayudantes/contexto.js';

after(limpiarTemporales);

test('alta, validaciones y búsqueda de productos', () => {
  const ctx = nuevoContexto();
  const p = ctx.servicios.productos;
  const vacuno = ctx.servicios.categorias.listar('producto').find((c) => c.nombre === 'Vacuno');
  const asado = p.crear({
    nombre: ' Asado de tira ',
    unidad: 'kg',
    precio: 1390000,
    categoria_id: vacuno.id,
    plu: 1,
    stock_inicial: 5000,
  });
  assert.equal(asado.nombre, 'Asado de tira');
  assert.equal(asado.categoria, 'Vacuno');
  assert.equal(asado.stock_actual, 5000);
  const carbon = p.crear({
    nombre: 'Carbón',
    unidad: 'unidad',
    precio: 550000,
    codigo_barras: '7790001000019',
  });
  assert.equal(p.porCodigoBarras('7790001000019').id, carbon.id);
  assert.equal(p.porPlu(1).id, asado.id);
  assert.equal(p.buscar('ASADO')[0].id, asado.id);
  assert.equal(p.buscar('carbon')[0].id, carbon.id, 'busca sin acentos');
  assert.equal(p.buscar('7790001000019')[0].id, carbon.id);
  assert.deepEqual(p.buscar(''), []);
  assert.equal(p.listar({ texto: 'tira' }).length, 1);
  assert.equal(p.listar({ categoria_id: vacuno.id }).length, 1);

  const invalidos = [
    [{ nombre: '', unidad: 'kg', precio: 1 }, /nombre/],
    [{ nombre: 'x'.repeat(90), unidad: 'kg', precio: 1 }, /largo/],
    [{ nombre: 'X', unidad: 'litro', precio: 1 }, /unidad/],
    [{ nombre: 'X', unidad: 'kg', precio: -1 }, /precio/],
    [{ nombre: 'X', unidad: 'kg', precio: 1.5 }, /precio/],
    [{ nombre: 'X', unidad: 'kg', precio: 1, costo: -2 }, /costo/],
    [{ nombre: 'X', unidad: 'kg', precio: 1, codigo_barras: 'a b' }, /código de barras/],
    [{ nombre: 'X', unidad: 'kg', precio: 1, plu: 0 }, /PLU/],
    [{ nombre: 'X', unidad: 'kg', precio: 1, stock_minimo: -1 }, /stock mínimo/],
    [{ nombre: 'X', unidad: 'kg', precio: 1, categoria_id: 999 }, /categoría/],
    [{ nombre: 'X', unidad: 'kg', precio: 1, codigo_barras: '7790001000019' }, /ya lo usa/],
    [{ nombre: 'X', unidad: 'kg', precio: 1, plu: 1 }, /ya lo usa/],
    [{ nombre: 'X', unidad: 'kg', precio: 1, stock_inicial: 1.5 }, /stock inicial/],
  ];
  for (const [datos, patron] of invalidos) assert.throws(() => p.crear(datos), patron, JSON.stringify(datos));
  assert.throws(() => p.obtener(999), /No se encontró/);
  assert.equal(
    p.crear({ nombre: 'Negativo', unidad: 'unidad', precio: 1, stock_inicial: -2 }).stock_actual,
    -2,
  );
});

test('cambiar el precio requiere PIN y queda en el historial', () => {
  const ctx = nuevoContexto();
  const p = ctx.servicios.productos;
  const asado = crearProducto(ctx, { precio: 10000, stock: 1000 });
  assert.throws(
    () => p.actualizar(asado.id, { precio: 1200000 }),
    (e) => e.codigo === 'PIN_REQUERIDO',
  );
  const sinPrecio = p.actualizar(asado.id, { nombre: 'Asado especial', costo: 700000 });
  assert.equal(sinPrecio.nombre, 'Asado especial');
  const conPin = p.actualizar(asado.id, { precio: 1200000 }, { autorizado: true });
  assert.equal(conPin.precio, 1200000);
  const hist = p.historialPrecios(asado.id);
  assert.equal(hist[0].precio_anterior, 1000000);
  assert.equal(hist[0].precio_nuevo, 1200000);
  assert.equal(hist.length, 3);
  assert.throws(() => p.actualizar(asado.id, { unidad: 'unidad' }), /unidad/);
  assert.ok(ctx.servicios.auditoria.listar().some((a) => a.accion === 'precio_cambiado'));
  p.registrarCosto(asado.id, 800000, 'Ingreso');
  p.registrarCosto(asado.id, 800000, 'Igual');
  assert.equal(p.obtener(asado.id).costo, 800000);
  assert.equal(p.historialPrecios(asado.id).length, 4);
});

test('importación desde planilla con errores por fila', () => {
  const ctx = nuevoContexto();
  const p = ctx.servicios.productos;
  const existente = crearProducto(ctx, { nombre: 'Vacío', precio: 15000, stock: 2000 });
  const filas = [
    { Nombre: 'Vacío', Unidad: 'kg', Precio: '16.500,00', Stock: '3,5', Categoría: 'Vacuno' },
    {
      Nombre: 'Chorizo',
      Unidad: 'KG',
      Precio: 8900,
      Costo: 6000,
      'Stock mínimo': '2',
      Categoria: 'Embutidos',
      PLU: 61,
    },
    { Nombre: 'Carbón', Unidad: 'u', Precio: '5500', Código: '7790001000019', Stock: 10, Activo: 'si' },
    { Nombre: '', Unidad: 'kg', Precio: 100 },
    { Nombre: 'Malo', Unidad: 'litro', Precio: 'abc' },
    { Nombre: 'Chorizo', Unidad: 'kg', Precio: 1 },
    { Nombre: 'Costo malo', Unidad: 'kg', Precio: 1, Costo: 'x', Stock: 'y' },
    { Nombre: 'Unidad decimal', Unidad: 'unidad', Precio: 1, Stock: '1,5' },
  ];
  const vista = p.importar(filas);
  assert.equal(vista.nuevos, 2);
  assert.equal(vista.actualizados, 1);
  assert.equal(vista.cambian_precio, 1);
  assert.deepEqual(
    vista.errores.map((e) => e.fila),
    [5, 6, 7, 8, 9],
  );
  assert.match(vista.errores[0].mensajes[0], /nombre/);
  assert.match(vista.errores[2].mensajes[0], /repetido/);
  assert.equal(p.listar().length, 1, 'validar no guarda nada');
  assert.throws(
    () => p.importar(filas, { aplicar: true }),
    (e) => e.codigo === 'PIN_REQUERIDO',
  );
  const r = p.importar(filas, { aplicar: true, autorizado: true });
  assert.equal(r.aplicado, true);
  const vacio = p.obtener(existente.id);
  assert.equal(vacio.precio, 1650000);
  assert.equal(vacio.stock_actual, 3500);
  const chorizo = p.listar({ texto: 'chorizo' })[0];
  assert.equal(chorizo.categoria, 'Embutidos');
  assert.equal(chorizo.stock_minimo, 2000);
  assert.equal(chorizo.costo, 600000);
  assert.equal(p.porCodigoBarras('7790001000019').stock_actual, 10);
  assert.throws(() => p.importar([]), /vacía/);
  assert.throws(() => p.importar(new Array(10001).fill({})), /demasiadas/);
  // Sin cambios de precio no necesita PIN
  assert.equal(p.importar([{ Nombre: 'Nuevo', Unidad: 'kg', Precio: 100 }], { aplicar: true }).nuevos, 1);
  assert.equal(ctx.servicios.stock.verificarIntegridad().ok, true);
});

test('actualización masiva de precios con vista previa y redondeo', () => {
  const ctx = nuevoContexto();
  const p = ctx.servicios.productos;
  const vacuno = ctx.servicios.categorias.listar('producto').find((c) => c.nombre === 'Vacuno');
  const a = crearProducto(ctx, { nombre: 'Asado', precio: 12345, categoria_id: vacuno.id });
  const b = crearProducto(ctx, { nombre: 'Vacío', precio: 15000, categoria_id: vacuno.id });
  const c = crearProducto(ctx, { nombre: 'Pollo', precio: 4000 });

  const vista = p.previsualizarPrecios({ modo: 'porcentaje', valor: 1000, categoria_id: vacuno.id });
  assert.equal(vista.filas.length, 2);
  const fa = vista.filas.find((f) => f.id === a.id);
  assert.equal(fa.precio_nuevo, 1358000, '$13.579,50 redondeado a $10 → $13.580');
  assert.equal(p.obtener(a.id).precio, 1234500, 'la vista previa no guarda');

  const sinRedondeo = p.previsualizarPrecios({
    modo: 'porcentaje',
    valor: 1000,
    producto_ids: [a.id],
    redondear: false,
  });
  assert.equal(sinRedondeo.filas[0].precio_nuevo, 1357950);

  const monto = p.previsualizarPrecios({ modo: 'monto', valor: 50000, producto_ids: [c.id] });
  assert.equal(monto.filas[0].precio_nuevo, 450000);
  const baja = p.previsualizarPrecios({ modo: 'monto', valor: -1000000, producto_ids: [c.id] });
  assert.equal(baja.filas[0].precio_nuevo, 0);

  assert.throws(
    () => p.aplicarPrecios({ modo: 'porcentaje', valor: 1000 }),
    (e) => e.codigo === 'PIN_REQUERIDO',
  );
  const r = p.aplicarPrecios(
    { modo: 'porcentaje', valor: 1000, categoria_id: vacuno.id },
    { autorizado: true },
  );
  assert.equal(r.actualizados, 2);
  assert.equal(p.obtener(b.id).precio, 1650000);
  assert.equal(p.obtener(c.id).precio, 400000, 'otra categoría no cambia');
  const hist = p.historialPrecios(b.id)[0];
  assert.equal(hist.lote_id, r.lote_id);
  assert.match(hist.motivo, /10 %/);
  assert.equal(p.lotesPrecios()[0].cantidad_productos, 2);
  assert.equal(
    p.previsualizarPrecios({ modo: 'porcentaje', valor: 500 }).filas.length,
    3,
    'sin filtro: todos',
  );

  assert.throws(() => p.previsualizarPrecios({ modo: 'x', valor: 1 }), /porcentaje o por monto/);
  assert.throws(() => p.previsualizarPrecios({ modo: 'monto', valor: 0 }), /valor/);
  assert.throws(() => p.previsualizarPrecios({ modo: 'porcentaje', valor: -10000 }), /cero o menos/);
  assert.throws(
    () => p.previsualizarPrecios({ modo: 'monto', valor: 1, categoria_id: 999 }),
    /No hay productos/,
  );
  assert.throws(
    () => p.aplicarPrecios({ modo: 'monto', valor: 1, producto_ids: [c.id] }, { autorizado: true }),
    /Ningún precio/,
  );
});
