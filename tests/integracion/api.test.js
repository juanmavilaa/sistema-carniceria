import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CODIGO_ANULACION, limpiarTemporales, nuevaApp } from '../ayudantes/contexto.js';
import { completarEan13 } from '../../src/balanza/parser.js';

after(limpiarTemporales);

describe('seguridad y sistema', () => {
  test('salud, archivos estáticos y 404', async () => {
    const { app, pedir } = await nuevaApp();
    assert.equal((await pedir('GET', '/api/salud')).json.ok, true);
    const index = await app.inject({ method: 'GET', url: '/', headers: { host: '127.0.0.1:3210' } });
    assert.equal(index.statusCode, 200);
    assert.match(index.body, /<html/);
    assert.equal(index.headers['x-frame-options'], 'DENY');
    const compartido = await app.inject({ method: 'GET', url: '/compartido/dinero.js' });
    assert.equal(compartido.statusCode, 200);
    const r = await pedir('GET', '/api/no-existe');
    assert.equal(r.estado, 404);
    assert.match(r.json.error, /No existe/);
    assert.equal((await app.inject({ method: 'GET', url: '/nada.html' })).statusCode, 404);
  });

  test('rechaza otros hosts, otros orígenes y pedidos sin la cabecera del sistema', async () => {
    const { app, pedir } = await nuevaApp();
    const host = await app.inject({ method: 'GET', url: '/api/salud', headers: { host: 'malicioso.com' } });
    assert.equal(host.statusCode, 403);
    const origen = await pedir(
      'POST',
      '/api/caja/abrir',
      { fondo_inicial: 0 },
      { cabeceras: { origin: 'http://malicioso.com' } },
    );
    assert.equal(origen.estado, 403);
    const sinCabecera = await app.inject({
      method: 'POST',
      url: '/api/caja/abrir',
      payload: { fondo_inicial: 0 },
    });
    assert.equal(sinCabecera.statusCode, 403);
    const local = await pedir(
      'POST',
      '/api/caja/abrir',
      { fondo_inicial: 0 },
      { cabeceras: { origin: 'http://127.0.0.1:3210' } },
    );
    assert.equal(local.estado, 201);
  });

  test('errores de validación en lenguaje humano', async () => {
    const { pedir } = await nuevaApp();
    const casos = [
      ['POST', '/api/caja/abrir', {}, /Falta completar: fondo inicial/],
      ['POST', '/api/caja/abrir', { fondo_inicial: 'mucho' }, /formato incorrecto/],
      ['POST', '/api/caja/abrir', { fondo_inicial: -5 }, /demasiado chico/],
      ['POST', '/api/caja/abrir', { fondo_inicial: 1, extra: 1 }, /no corresponde/],
      ['POST', '/api/productos', { nombre: 'x'.repeat(100), unidad: 'kg', precio: 1 }, /demasiado largo/],
      ['POST', '/api/productos', { nombre: 'x', unidad: 'litro', precio: 1 }, /no es válido/],
      ['POST', '/api/categorias', { nombre: 'x', tipo: 'producto' }, /PIN/],
      ['GET', '/api/categorias?tipo=otra', null, /no es válido/],
      ['GET', '/api/ventas/abc', null, /formato incorrecto/],
      [
        'POST',
        '/api/pagos-proveedores',
        { proveedor_id: 1, monto: 1e14, medio_pago_id: 1 },
        /demasiado grande/,
      ],
      [
        'POST',
        '/api/ventas',
        { items: [{ producto_id: 1 }], pagos: new Array(11).fill({ medio_pago_id: 1, monto: 1 }) },
        /demasiados/,
      ],
      ['POST', '/api/compras', { proveedor_id: 1, total: 1, fecha: '7/10' }, /no es válido/],
    ];
    for (const [m, url, body, patron] of casos) {
      const r = await pedir(m, url, body);
      assert.ok(r.estado >= 400 && r.estado < 500, `${url} → ${r.estado}`);
      assert.match(r.json.error, patron, `${m} ${url}: ${r.json.error}`);
    }
  });

  test('PIN: verificar, token, cambiar, salir, bloqueo', async () => {
    const { pedir, autorizar } = await nuevaApp();
    assert.equal((await pedir('POST', '/api/pin/verificar', { pin: '0000' })).estado, 403);
    const ok = await autorizar();
    assert.equal(ok.estado, 200);
    assert.equal(ok.json.duracion_segundos, 300);
    assert.equal((await pedir('GET', '/api/pin/estado', null, { conToken: true })).json.autorizado, true);
    assert.equal((await pedir('GET', '/api/pin/estado')).json.autorizado, false);
    assert.equal((await pedir('POST', '/api/pin/cambiar', { actual: '1234', nuevo: '12' })).estado, 400);
    assert.equal((await pedir('POST', '/api/pin/cambiar', { actual: '1234', nuevo: '5678' })).estado, 200);
    assert.equal(
      (await pedir('GET', '/api/pin/estado', null, { conToken: true })).json.autorizado,
      false,
      'cambiar el PIN revoca tokens',
    );
    await autorizar('5678');
    await pedir('POST', '/api/pin/salir', null, { conToken: true });
    assert.equal((await pedir('GET', '/api/pin/estado', null, { conToken: true })).json.autorizado, false);
    for (let i = 0; i < 5; i++) await pedir('POST', '/api/pin/verificar', { pin: '0000' });
    assert.equal((await pedir('POST', '/api/pin/verificar', { pin: '5678' })).estado, 429);
  });
});

describe('asistente y configuración', () => {
  test('asistente inicial por API', async () => {
    const { pedir } = await nuevaApp({ completar: false });
    const inicio = await pedir('GET', '/api/inicio');
    assert.equal(inicio.json.asistente_completado, false);
    assert.equal((await pedir('GET', '/api/asistente')).json.completado, false);
    assert.equal(
      (await pedir('POST', '/api/asistente', { comercio: { nombre: 'X' }, pin: '12' })).estado,
      400,
    );
    const r = await pedir('POST', '/api/asistente', {
      comercio: { nombre: 'La Vaca Feliz', direccion: 'Calle 123' },
      pin: '2468',
      medios_pago: ['debito', 'qr'],
      categorias_producto: ['Vacuno'],
      categorias_gasto: ['Luz'],
      datos_ejemplo: true,
    });
    assert.equal(r.estado, 200);
    assert.equal(r.json.completado, true);
    const despues = await pedir('GET', '/api/inicio');
    assert.equal(despues.json.configuracion.comercio.nombre, 'La Vaca Feliz');
    assert.ok(despues.json.categorias_producto.length >= 5);
    assert.equal(
      (await pedir('POST', '/api/asistente', { comercio: { nombre: 'X' }, pin: '1111' })).estado,
      409,
    );
  });

  test('configuración, categorías, medios y auditoría con PIN', async () => {
    const { pedir, autorizar } = await nuevaApp();
    const conf = await pedir('GET', '/api/configuracion');
    assert.equal(conf.json.pin_hash, undefined);
    const sinPin = await pedir('PUT', '/api/configuracion', { semana_inicio: 0 });
    assert.equal(sinPin.estado, 403);
    assert.equal(sinPin.json.codigo, 'PIN_REQUERIDO');
    await autorizar();
    const con = await pedir(
      'PUT',
      '/api/configuracion',
      { semana_inicio: 0, apariencia: { color_acento: '#123456' } },
      { conToken: true },
    );
    assert.equal(con.json.semana_inicio, 0);
    assert.equal(
      (await pedir('PUT', '/api/configuracion', { semana_inicio: 8 }, { conToken: true })).estado,
      400,
    );

    const cat = await pedir(
      'POST',
      '/api/categorias',
      { nombre: 'Achuras', tipo: 'producto' },
      { conToken: true },
    );
    assert.equal(cat.estado, 201);
    assert.equal(
      (await pedir('PUT', `/api/categorias/${cat.json.id}`, { nombre: 'Menudencias' }, { conToken: true }))
        .json.nombre,
      'Menudencias',
    );
    assert.equal((await pedir('GET', '/api/categorias?tipo=producto')).json.length, 3);
    assert.equal(
      (await pedir('DELETE', `/api/categorias/${cat.json.id}`, null, { conToken: true })).json.eliminada,
      true,
    );
    assert.equal((await pedir('DELETE', '/api/categorias/999', null, { conToken: true })).estado, 404);

    const mp = await pedir('POST', '/api/medios-pago', { nombre: 'Cuenta DNI' }, { conToken: true });
    assert.equal(mp.estado, 201);
    assert.equal(
      (await pedir('PUT', `/api/medios-pago/${mp.json.id}`, { activo: false }, { conToken: true })).json
        .activo,
      0,
    );
    // Efectivo y Postnet de fábrica, los 4 medios anteriores (inactivos) y el nuevo.
    assert.equal((await pedir('GET', '/api/medios-pago')).json.length, 7);

    assert.equal((await pedir('GET', '/api/auditoria')).estado, 403);
    const aud = await pedir('GET', '/api/auditoria', null, { conToken: true });
    assert.ok(aud.json.some((a) => a.accion === 'configuracion_cambiada'));
  });
});

describe('productos, precios y stock', () => {
  test('CRUD, búsqueda, historial, importación y precios masivos', async () => {
    const { pedir, autorizar } = await nuevaApp();
    const p = await pedir('POST', '/api/productos', {
      nombre: 'Asado',
      unidad: 'kg',
      precio: 1000000,
      plu: 1,
      stock_inicial: 5000,
    });
    assert.equal(p.estado, 201);
    assert.equal(
      (await pedir('POST', '/api/productos', { nombre: 'Otro', unidad: 'kg', precio: 1, plu: 1 })).json.error,
      'El PLU 1 ya lo usa "Asado".',
    );
    assert.equal((await pedir('GET', `/api/productos/${p.json.id}`)).json.nombre, 'Asado');
    assert.equal((await pedir('GET', '/api/productos/999')).estado, 404);
    assert.equal((await pedir('GET', '/api/productos?texto=asa')).json.length, 1);
    assert.equal((await pedir('GET', '/api/productos/buscar?q=asa')).json[0].id, p.json.id);
    assert.equal(
      (await pedir('PUT', `/api/productos/${p.json.id}`, { precio: 1100000 })).json.codigo,
      'PIN_REQUERIDO',
    );
    await autorizar();
    assert.equal(
      (await pedir('PUT', `/api/productos/${p.json.id}`, { precio: 1100000 }, { conToken: true })).json
        .precio,
      1100000,
    );
    assert.equal((await pedir('GET', `/api/productos/${p.json.id}/historial`)).json.length, 2);

    const filas = [{ nombre: 'Vacío', unidad: 'kg', precio: '15000' }, { nombre: '' }];
    const vista = await pedir('POST', '/api/productos/importar', { filas });
    assert.equal(vista.json.nuevos, 1);
    assert.equal(vista.json.errores.length, 1);
    assert.equal(
      (await pedir('POST', '/api/productos/importar', { filas, aplicar: true })).json.aplicado,
      true,
    );

    const prev = await pedir('POST', '/api/precios/previsualizar', { modo: 'porcentaje', valor: 1000 });
    assert.equal(prev.json.filas.length, 2);
    assert.equal(
      (await pedir('POST', '/api/precios/aplicar', { modo: 'porcentaje', valor: 1000 })).json.codigo,
      'PIN_REQUERIDO',
    );
    assert.equal(
      (await pedir('POST', '/api/precios/aplicar', { modo: 'porcentaje', valor: 1000 }, { conToken: true }))
        .json.actualizados,
      2,
    );
    assert.equal((await pedir('GET', '/api/precios/lotes')).json.length, 1);

    const stock = await pedir('GET', '/api/stock');
    assert.equal(stock.json.length, 2);
    assert.equal(
      (await pedir('POST', `/api/stock/${p.json.id}/ajuste`, { tipo: 'merma', cantidad: 500, motivo: 'x' }))
        .estado,
      403,
    );
    const aj = await pedir(
      'POST',
      `/api/stock/${p.json.id}/ajuste`,
      { tipo: 'merma', cantidad: 500, motivo: 'Vencido' },
      { conToken: true },
    );
    assert.equal(aj.json.stock_actual, 4500);
    assert.equal((await pedir('GET', `/api/stock/${p.json.id}/movimientos`)).json.movimientos.length, 2);
    assert.equal((await pedir('GET', '/api/stock/alertas')).json.cantidad, 1);
    assert.equal((await pedir('GET', '/api/stock?solo_alertas=true')).json.length, 1);
  });
});

describe('caja y ventas', () => {
  test('flujo completo de caja por API', async () => {
    const { pedir, autorizar } = await nuevaApp();
    const asado = (
      await pedir('POST', '/api/productos', {
        nombre: 'Asado',
        unidad: 'kg',
        precio: 1000000,
        plu: 7,
        stock_inicial: 10000,
      })
    ).json;
    assert.equal((await pedir('GET', '/api/caja')).json.caja, null);
    const sinCaja = await pedir('POST', '/api/ventas', {
      items: [{ producto_id: asado.id, cantidad: 1000 }],
      pagos: [{ medio_pago_id: 1, monto: 1000000 }],
    });
    assert.equal(sinCaja.estado, 409);
    assert.match(sinCaja.json.error, /caja está cerrada/);
    assert.equal((await pedir('POST', '/api/caja/abrir', { fondo_inicial: 200000 })).estado, 201);
    assert.equal((await pedir('POST', '/api/caja/abrir', { fondo_inicial: 0 })).estado, 409);

    const codigo = completarEan13('200000701500');
    const esc = await pedir('GET', `/api/ventas/codigo/${codigo}`);
    assert.equal(esc.json.tipo, 'balanza');
    assert.equal(esc.json.item.importe, 1500000);
    assert.equal((await pedir('GET', '/api/ventas/codigo/0000')).estado, 404);

    const calc = await pedir('POST', '/api/ventas/calcular', {
      items: [esc.json.item],
      pagos: [{ medio_pago_id: 1, monto: 2000000 }],
    });
    assert.equal(calc.json.pagos.vuelto, 500000);

    const v = await pedir('POST', '/api/ventas', {
      items: [esc.json.item, { origen: 'generico', descripcion: 'Bolsa', importe: 10000 }],
      pagos: [
        { medio_pago_id: 2, monto: 1000000 },
        { medio_pago_id: 1, monto: 600000 },
      ],
    });
    assert.equal(v.estado, 201, JSON.stringify(v.json));
    assert.equal(v.json.venta.total, 1510000);
    assert.equal(v.json.vuelto, 90000);

    const grande = await pedir('POST', '/api/ventas', {
      items: [{ producto_id: asado.id, cantidad: 1000 }],
      descuento: { tipo: 'porcentaje', valor: 5000 },
      pagos: [{ medio_pago_id: 1, monto: 500000 }],
    });
    assert.equal(grande.json.codigo, 'PIN_REQUERIDO');

    assert.equal((await pedir('GET', '/api/ventas?fecha=2026-10-07')).json.length, 1);
    assert.equal((await pedir('GET', '/api/ventas?desde=2026-10-01&hasta=2026-10-07')).json.length, 1);
    assert.equal((await pedir('GET', `/api/ventas/${v.json.venta_id}`)).json.items.length, 2);
    assert.equal((await pedir('POST', `/api/ventas/${v.json.venta_id}/facturar`, {})).estado, 409);

    const susp = await pedir('POST', '/api/ventas-suspendidas', {
      items: [{ producto_id: asado.id, cantidad: 500 }],
      descripcion: 'Don José',
    });
    assert.equal(susp.estado, 201);
    assert.equal((await pedir('GET', '/api/ventas-suspendidas')).json.length, 1);
    assert.equal(
      (await pedir('POST', `/api/ventas-suspendidas/${susp.json.id}/retomar`)).json.items.length,
      1,
    );
    const susp2 = await pedir('POST', '/api/ventas-suspendidas', {
      items: [{ producto_id: asado.id, cantidad: 500 }],
    });
    assert.equal((await pedir('DELETE', `/api/ventas-suspendidas/${susp2.json.id}`)).json.ok, true);
    assert.equal((await pedir('DELETE', `/api/ventas-suspendidas/${susp2.json.id}`)).estado, 404);

    assert.equal(
      (await pedir('POST', `/api/ventas/${v.json.venta_id}/anular`, { motivo: 'x' })).json.codigo,
      'CODIGO_ANULACION_INVALIDO',
    );
    await autorizar();
    const an = await pedir(
      'POST',
      `/api/ventas/${v.json.venta_id}/anular`,
      { motivo: 'Error de carga', codigo: CODIGO_ANULACION },
      { conToken: true },
    );
    assert.equal(an.json.estado, 'anulada');

    const mov = await pedir('POST', '/api/caja/movimientos', {
      tipo: 'retiro',
      monto: 50000,
      motivo: 'Cambio',
    });
    assert.equal(mov.estado, 201);
    const caja = await pedir('GET', '/api/caja');
    assert.equal(caja.json.totales.retiros, 50000);
    const cierre = await pedir('POST', '/api/caja/cerrar', {
      contados: [{ medio_pago_id: 1, contado: 150000 }],
    });
    assert.equal(cierre.json.caja.estado, 'cerrada');
    assert.equal(cierre.json.caja.diferencia_total, 0);
    // Las cajas anteriores solo se ven con el PIN del dueño.
    assert.equal((await pedir('GET', '/api/caja/historial')).estado, 403);
    assert.equal((await pedir('GET', '/api/caja/historial', null, { conToken: true })).json.length, 1);
    assert.equal(
      (await pedir('GET', `/api/caja/${cierre.json.caja.id}`, null, { conToken: true })).json.arqueo.length >=
        1,
      true,
    );
    assert.equal((await pedir('GET', '/api/sistema/integridad')).json.stock.ok, true);
  });
});

describe('mercadería, proveedores, gastos y balance', () => {
  test('desposte, compras, pagos, gastos y balance por API', async () => {
    const { pedir, autorizar } = await nuevaApp();
    const a = (await pedir('POST', '/api/productos', { nombre: 'Asado', unidad: 'kg', precio: 1000000 }))
      .json;
    const b = (await pedir('POST', '/api/productos', { nombre: 'Picada', unidad: 'kg', precio: 800000 }))
      .json;
    const pl = await pedir('POST', '/api/plantillas', {
      nombre: 'Media res',
      merma: 1000,
      cortes: [
        { producto_id: a.id, porcentaje: 4000 },
        { producto_id: b.id, porcentaje: 5000 },
      ],
    });
    assert.equal(pl.estado, 201);
    assert.equal(
      (
        await pedir('POST', '/api/plantillas', {
          nombre: 'Mal',
          merma: 0,
          cortes: [{ producto_id: a.id, porcentaje: 10 }],
        })
      ).estado,
      400,
    );
    assert.equal((await pedir('GET', '/api/plantillas')).json.length, 1);
    assert.equal((await pedir('GET', `/api/plantillas/${pl.json.id}`)).json.cortes.length, 2);
    assert.equal(
      (await pedir('PUT', `/api/plantillas/${pl.json.id}`, { descripcion: 'Novillo' })).json.descripcion,
      'Novillo',
    );
    const calc = await pedir('POST', '/api/desposte/calcular', {
      plantilla_id: pl.json.id,
      peso_total: 100000,
      costo_total: 45000000,
    });
    assert.equal(calc.json.costo_kg, 500000);
    const prov = (
      await pedir('POST', '/api/proveedores', { razon_social: 'Frigorífico', cuit: '30-71234567-1' })
    ).json;
    assert.equal((await pedir('POST', '/api/proveedores', { razon_social: 'X', cuit: '1' })).estado, 400);
    assert.equal(
      (await pedir('PUT', `/api/proveedores/${prov.id}`, { telefono: '123' })).json.telefono,
      '123',
    );
    const ing = await pedir('POST', '/api/ingresos/desposte', {
      plantilla_id: pl.json.id,
      peso_total: 100000,
      costo_total: 45000000,
      proveedor_id: prov.id,
      cortes: calc.json.cortes.map((c) => ({ producto_id: c.producto_id, cantidad: c.cantidad })),
      compra: { numero_comprobante: 'A-1' },
    });
    assert.equal(ing.estado, 201, JSON.stringify(ing.json));
    const dir = await pedir('POST', '/api/ingresos/directo', {
      items: [{ producto_id: a.id, cantidad: 1000, costo_unitario: 500000 }],
    });
    assert.equal(dir.estado, 201);
    assert.equal((await pedir('GET', '/api/ingresos')).json.length, 2);
    assert.equal((await pedir('GET', `/api/ingresos/${ing.json.id}`)).json.items.length, 2);

    assert.equal((await pedir('GET', `/api/proveedores/${prov.id}`)).json.saldo, 45000000);
    const compra = await pedir('POST', '/api/compras', {
      proveedor_id: prov.id,
      total: 5000000,
      numero_comprobante: 'B-2',
    });
    assert.equal(compra.estado, 201);
    assert.equal((await pedir('GET', '/api/compras?pendientes=true')).json.length, 2);
    const pago = await pedir('POST', '/api/pagos-proveedores', {
      proveedor_id: prov.id,
      monto: 10000000,
      medio_pago_id: 4,
    });
    assert.equal(pago.estado, 201);
    assert.equal((await pedir('GET', '/api/pagos-proveedores')).json.length, 1);
    assert.equal((await pedir('GET', `/api/proveedores/${prov.id}/cuenta-corriente`)).json.saldo, 40000000);
    assert.equal((await pedir('GET', '/api/proveedores/deudas')).json.total, 40000000);
    assert.equal((await pedir('GET', '/api/proveedores')).json.length, 1);
    assert.equal((await pedir('DELETE', `/api/pagos-proveedores/${pago.json.id}`)).estado, 403);
    await autorizar();
    assert.equal(
      (await pedir('DELETE', `/api/pagos-proveedores/${pago.json.id}`, null, { conToken: true })).json.ok,
      true,
    );
    assert.equal(
      (await pedir('DELETE', `/api/compras/${compra.json.id}`, null, { conToken: true })).json.ok,
      true,
    );

    await pedir('POST', '/api/caja/abrir', { fondo_inicial: 100000 });
    const cats = (await pedir('GET', '/api/categorias?tipo=gasto')).json;
    const g = await pedir('POST', '/api/gastos', {
      categoria_id: cats[0].id,
      monto: 30000,
      medio_pago_id: 1,
      nota: 'Lamparita',
    });
    assert.equal(g.estado, 201);
    assert.equal((await pedir('GET', '/api/gastos')).json.length, 1);
    assert.equal((await pedir('DELETE', `/api/gastos/${g.json.id}`, null, { conToken: true })).json.ok, true);
    await pedir('POST', '/api/gastos', { categoria_id: cats[0].id, monto: 30000, medio_pago_id: 2 });

    // Ver el balance pide el PIN del dueño.
    assert.equal((await pedir('GET', '/api/balance/semana?fecha=2026-10-07')).estado, 403);
    await autorizar();
    const sem = await pedir('GET', '/api/balance/semana?fecha=2026-10-07', null, { conToken: true });
    assert.equal(sem.json.totales.compras, 45000000);
    assert.equal(sem.json.totales.gastos, 30000);
    assert.equal((await pedir('GET', '/api/balance/semana', null, { conToken: true })).estado, 200);
    assert.equal(
      (await pedir('GET', '/api/balance/dia?fecha=2026-10-07', null, { conToken: true })).json.totales.gastos,
      30000,
    );
    assert.equal(
      (await pedir('GET', '/api/balance/rango?desde=2026-10-01&hasta=2026-10-07', null, { conToken: true }))
        .json.por_dia.length,
      7,
    );
    assert.equal(
      (await pedir('GET', '/api/balance/rango?desde=2026-10-07&hasta=2026-10-01', null, { conToken: true }))
        .estado,
      400,
    );
  });
});

describe('balanza, facturación y respaldos', () => {
  test('balanza y facturación por API', async () => {
    const { pedir, autorizar } = await nuevaApp();
    assert.ok((await pedir('GET', '/api/balanza/presets')).json.length >= 4);
    const prueba = await pedir('POST', '/api/balanza/probar', { codigo: completarEan13('200000101000') });
    assert.equal(prueba.json.etiqueta.plu, 1);
    assert.equal((await pedir('GET', '/api/facturacion/estado')).json.modo, 'deshabilitado');
    assert.deepEqual((await pedir('GET', '/api/facturacion/pendientes')).json, []);
    assert.equal((await pedir('POST', '/api/facturacion/reintentar')).json.total, 0);
    assert.equal(
      (await pedir('POST', '/api/facturacion/archivo', { tipo: 'clave', contenido: '-----BEGIN' })).estado,
      403,
    );
    await autorizar();
    const arch = await pedir(
      'POST',
      '/api/facturacion/archivo',
      { tipo: 'certificado', contenido: '-----BEGIN CERT-----\nsecreto\n-----END CERT-----' },
      { conToken: true },
    );
    assert.equal(arch.json.certificado.cargado, true);
    const estado = await pedir('GET', '/api/facturacion/estado');
    assert.equal(JSON.stringify(estado.json).includes('secreto'), false, 'el certificado nunca se expone');

    // Facturación simulada por API
    await pedir(
      'PUT',
      '/api/configuracion',
      { facturacion: { modo: 'simulado', punto_venta: 1 } },
      { conToken: true },
    );
    const prod = (await pedir('POST', '/api/productos', { nombre: 'Pollo', unidad: 'kg', precio: 400000 }))
      .json;
    await pedir('POST', '/api/caja/abrir', { fondo_inicial: 0 });
    const v = await pedir('POST', '/api/ventas', {
      items: [{ producto_id: prod.id, cantidad: 1000 }],
      pagos: [{ medio_pago_id: 1, monto: 400000 }],
    });
    const f = await pedir('POST', `/api/ventas/${v.json.venta_id}/facturar`, {
      receptor: { tipo_doc: 'DNI', nro_doc: '30123456' },
    });
    assert.equal(f.json.ok, true);
    assert.equal(f.json.venta.comprobantes[0].simulado, 1);
  });

  test('respaldos por API: crear, listar, descargar y restaurar', async () => {
    const { pedir, autorizar, app } = await nuevaApp({ enArchivo: true });
    assert.equal((await pedir('POST', '/api/respaldos')).estado, 403);
    await autorizar();
    const r = await pedir('POST', '/api/respaldos', null, { conToken: true });
    assert.equal(r.estado, 201);
    const lista = await pedir('GET', '/api/respaldos');
    assert.equal(lista.json.respaldos.length, 1);
    assert.equal((await pedir('GET', `/api/respaldos/${r.json.archivo}/descargar`)).estado, 403);
    const desc = await pedir('GET', `/api/respaldos/${r.json.archivo}/descargar`, null, { conToken: true });
    assert.equal(desc.estado, 200);
    const contenido = desc.respuesta.rawPayload;
    assert.ok(contenido.length > 1000);
    assert.equal(
      (await pedir('GET', '/api/respaldos/..%2Fx.db/descargar', null, { conToken: true })).estado,
      400,
    );

    await pedir('POST', '/api/productos', { nombre: 'Después del respaldo', unidad: 'kg', precio: 1 });
    assert.equal((await pedir('POST', '/api/respaldos/restaurar', { archivo: r.json.archivo })).estado, 403);
    const rest = await pedir(
      'POST',
      '/api/respaldos/restaurar',
      { archivo: r.json.archivo },
      { conToken: true },
    );
    assert.equal(rest.json.ok, true);
    assert.equal((await pedir('GET', '/api/productos')).json.length, 0);

    const subir = await app.inject({
      method: 'POST',
      url: '/api/respaldos/restaurar-archivo',
      payload: contenido,
      headers: {
        'content-type': 'application/octet-stream',
        'x-carniceria': '1',
        'x-token-duenio': (await autorizar()).json.token,
      },
    });
    assert.equal(subir.statusCode, 200, subir.body);
    const basura = await app.inject({
      method: 'POST',
      url: '/api/respaldos/restaurar-archivo',
      payload: Buffer.from('basura'),
      headers: {
        'content-type': 'application/octet-stream',
        'x-carniceria': '1',
        'x-token-duenio': (await autorizar()).json.token,
      },
    });
    assert.equal(basura.statusCode, 400);
    assert.match(basura.json().error, /no es una base de datos válida/);
    const vacio = await app.inject({
      method: 'POST',
      url: '/api/respaldos/restaurar-archivo',
      payload: Buffer.alloc(0),
      headers: { 'content-type': 'application/octet-stream', 'x-carniceria': '1' },
    });
    assert.equal(vacio.statusCode, 400);
  });
});
