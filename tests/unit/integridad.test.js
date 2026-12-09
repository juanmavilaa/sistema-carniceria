import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  crearProducto,
  limpiarTemporales,
  medio,
  nuevoContexto,
  CODIGO_ANULACION,
} from '../ayudantes/contexto.js';

after(limpiarTemporales);

/** Generador pseudoaleatorio reproducible. */
function prng(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

for (const semilla of [1, 7, 42, 2026]) {
  test(`integridad de caja y stock tras una secuencia aleatoria de operaciones (semilla ${semilla})`, async () => {
    const azar = prng(semilla);
    const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
    const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
    const ctx = nuevoContexto();
    const s = ctx.servicios;
    const productos = [
      crearProducto(ctx, { nombre: 'Asado', precio: 12000, stock: 50000 }),
      crearProducto(ctx, { nombre: 'Vacío', precio: 15000, stock: 20000 }),
      crearProducto(ctx, { nombre: 'Pollo', precio: 4000, stock: 30000 }),
      crearProducto(ctx, { nombre: 'Carbón', unidad: 'unidad', precio: 5500, stock: 20 }),
      crearProducto(ctx, { nombre: 'Sal', unidad: 'unidad', precio: 1200, stock: 3 }),
    ];
    const medios = s.mediosPago.listar({ soloActivos: true });
    const efectivo = medio(ctx, 'efectivo');
    const prov = s.proveedores.crear({ razon_social: 'Proveedor' });
    const luz = s.categorias.listar('gasto')[0];
    const plantilla = s.mercaderia.crearPlantilla({
      nombre: 'Pieza',
      merma: 1000,
      cortes: [
        { producto_id: productos[0].id, porcentaje: 6000 },
        { producto_id: productos[1].id, porcentaje: 3000 },
      ],
    });
    const ventas = [];
    const cajas = [];

    const verificar = () => {
      assert.deepEqual(s.stock.verificarIntegridad(), { ok: true, diferencias: [] });
      const abierta = s.caja.abierta();
      if (abierta) assert.equal(s.caja.verificarIntegridad(abierta.id).ok, true);
    };

    for (let paso = 0; paso < 150; paso++) {
      ctx.reloj.avanzar(entre(1, 40) * 60 * 1000);
      if (!s.caja.abierta()) {
        cajas.push(s.caja.abrir({ fondo_inicial: entre(0, 5) * 100000 }).caja.id);
        continue;
      }
      const op = azar();
      try {
        if (op < 0.5) {
          const items = Array.from({ length: entre(1, 4) }, () => {
            const p = elegir(productos);
            if (azar() < 0.1)
              return { origen: 'generico', descripcion: 'Varios', importe: entre(1, 50) * 10000 };
            return {
              producto_id: p.id,
              cantidad: p.unidad === 'kg' ? entre(100, 3000) : entre(1, 3),
              origen: 'busqueda',
            };
          });
          const calc = s.ventas.calcular({ items, pagos: [] });
          const total = calc.totales.total;
          const pagos = [];
          if (azar() < 0.4) {
            const parte = Math.floor(total * azar());
            const m = elegir(medios.filter((x) => !x.es_efectivo));
            if (parte > 0) pagos.push({ medio_pago_id: m.id, monto: parte });
            pagos.push({ medio_pago_id: efectivo, monto: total - parte + entre(0, 3) * 100000 });
          } else {
            const m = elegir(medios);
            pagos.push({ medio_pago_id: m.id, monto: m.es_efectivo ? total + entre(0, 5) * 50000 : total });
          }
          const r = await s.ventas.cobrar({ items, pagos });
          ventas.push(r.venta_id);
        } else if (op < 0.58 && ventas.length) {
          const id = elegir(ventas);
          if (s.ventas.obtener(id).estado === 'completada')
            await s.ventas.anular(id, { motivo: 'prueba', codigo: CODIGO_ANULACION }, { autorizado: true });
        } else if (op < 0.64) {
          s.caja.movimientoManual({
            tipo: elegir(['ingreso', 'retiro']),
            monto: entre(1, 20) * 10000,
            motivo: 'prueba',
          });
        } else if (op < 0.7) {
          s.mercaderia.ingresoDirecto({
            items: [
              {
                producto_id: elegir(productos).id,
                cantidad: entre(1, 20000),
                costo_unitario: entre(1, 9) * 100000,
              },
            ],
          });
        } else if (op < 0.74) {
          s.mercaderia.ingresoDesposte({
            plantilla_id: plantilla.id,
            peso_total: entre(50000, 120000),
            costo_total: entre(1, 9) * 10000000,
          });
        } else if (op < 0.79) {
          const p = elegir(productos);
          s.stock.ajustar(p.id, {
            tipo: elegir(['ajuste', 'merma']),
            cantidad: entre(1, 500),
            motivo: 'prueba',
          });
        } else if (op < 0.84) {
          s.gastos.crear({
            categoria_id: luz.id,
            monto: entre(1, 30) * 10000,
            medio_pago_id: elegir(medios).id,
          });
        } else if (op < 0.89) {
          s.proveedores.crearCompra({ proveedor_id: prov.id, total: entre(10, 100) * 100000 });
        } else if (op < 0.94) {
          const saldo = s.proveedores.obtener(prov.id).saldo;
          if (saldo > 0)
            s.proveedores.registrarPago({
              proveedor_id: prov.id,
              monto: entre(1, saldo),
              medio_pago_id: elegir(medios).id,
            });
        } else {
          const res = s.caja.resumen(s.caja.abierta().id);
          const contados = res.por_medio.map((m) => ({
            medio_pago_id: m.medio_pago_id,
            contado: Math.max(0, m.esperado + entre(-2, 2) * 1000),
          }));
          const cierre = s.caja.cerrar({ contados });
          const sumaMov = cierre.movimientos.reduce((a, m) => a + m.monto, 0);
          const sumaEsperado = cierre.arqueo.reduce((a, x) => a + x.esperado, 0);
          assert.equal(sumaEsperado, sumaMov, 'el esperado del arqueo coincide con la suma de movimientos');
          assert.equal(
            cierre.caja.diferencia_total,
            cierre.arqueo.reduce((a, x) => a + x.diferencia, 0),
          );
        }
      } catch (e) {
        if (!['ErrorNegocio'].includes(e.name)) throw e;
      }
      verificar();
    }

    // Integridad global: los pagos de ventas coinciden con los movimientos de venta en todas las cajas
    for (const id of cajas) assert.equal(s.caja.verificarIntegridad(id).ok, true);
    const totalVentas = ctx.db
      .prepare("SELECT COALESCE(SUM(total),0) FROM ventas WHERE estado = 'completada'")
      .pluck()
      .get();
    const balance = s.balance.rango('2026-10-01', ctx.hoy());
    assert.equal(balance.totales.ventas, totalVentas);
    assert.equal(
      balance.por_medio.reduce((a, m) => a + m.total, 0),
      totalVentas,
    );
    const movVentas = ctx.db
      .prepare("SELECT COALESCE(SUM(monto),0) FROM caja_movimientos WHERE tipo IN ('venta','anulacion')")
      .pluck()
      .get();
    assert.equal(movVentas, totalVentas, 'ventas menos anulaciones en caja = ventas vigentes');
    assert.ok(ventas.length > 20);
  });
}
