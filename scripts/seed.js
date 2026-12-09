// Carga datos de ejemplo realistas: catálogo de una carnicería, proveedores, compras, gastos
// y varias semanas de ventas con sus cajas. Uso: npm run seed [-- --semanas 4] [-- --forzar]
import { join } from 'node:path';
import { crearContexto } from '../src/contexto.js';
import { cargarCatalogoEjemplo } from '../src/datosEjemplo.js';
import { carpetaDatos } from './comun.js';

const args = process.argv.slice(2);
const semanas = Number(args[args.indexOf('--semanas') + 1]) || 4;
const forzar = args.includes('--forzar');
const dataDir = carpetaDatos();

/** Generador pseudoaleatorio reproducible (siempre los mismos datos). */
function prng(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const azar = prng(20261007);
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
const elegirPonderado = (lista) => {
  const total = lista.reduce((s, x) => s + x.peso, 0);
  let r = azar() * total;
  for (const x of lista) {
    r -= x.peso;
    if (r <= 0) return x;
  }
  return lista[lista.length - 1];
};

let actual = new Date();
const ctx = crearContexto({ dataDir, reloj: () => new Date(actual) });
const s = ctx.servicios;
// Durante la carga no se generan respaldos por cada cierre de caja.
const crearRespaldo = s.respaldos.crearSincronico;
s.respaldos.crearSincronico = () => null;

const ventasExistentes = ctx.db.prepare('SELECT COUNT(*) FROM ventas').pluck().get();
if (ventasExistentes > 0 && !forzar) {
  console.error(
    `La base ya tiene ${ventasExistentes} ventas. Para no mezclar datos, primero ejecutá "npm run reset" (o usá --forzar).`,
  );
  process.exit(1);
}

const hoy = new Date();
hoy.setHours(0, 0, 0, 0);
const inicio = new Date(hoy);
inicio.setDate(inicio.getDate() - semanas * 7);
const fijar = (dia, h, m = 0) => {
  actual = new Date(dia);
  actual.setHours(h, m, entre(0, 59), 0);
};

fijar(inicio, 7, 30);
if (!s.asistente.completado()) {
  s.asistente.completar({
    comercio: {
      nombre: 'Carnicería Don Pepe',
      direccion: 'Av. San Martín 1234, Ramos Mejía',
      telefono: '11 4658-0000',
      cuit: '20-28765432-5',
    },
    pin: '1234',
    // Como en el local real: efectivo y Postnet (tarjetas, QR y transferencias pasan por el Postnet).
    medios_pago: ['postnet'],
    categorias_producto: ['Vacuno', 'Cerdo', 'Pollo', 'Achuras', 'Embutidos', 'Almacén'],
    categorias_gasto: [
      'Alquiler',
      'Luz',
      'Gas',
      'Agua',
      'Sueldos',
      'Impuestos',
      'Insumos',
      'Mantenimiento',
      'Otros',
    ],
    datos_ejemplo: true,
  });
} else {
  cargarCatalogoEjemplo(ctx);
}

const productos = s.productos.listar({ activo: true });
const porNombre = (n) => productos.find((p) => p.nombre === n);
const proveedores = s.proveedores.listar();
const prov = (rubro) => proveedores.find((p) => p.rubro === rubro) ?? proveedores[0];
const plantilla = (n) => s.mercaderia.listarPlantillas().find((p) => p.nombre === n);
// Código de barras de anulación que trae el sistema hasta que el dueño genere uno propio.
const CODIGO_ANULACION_INICIAL = '7798162838854';
const medios = s.mediosPago.listar({ soloActivos: true });
// Todo lo que no es efectivo se cobra y paga por Postnet.
const medio = (c) => medios.find((m) => m.codigo === c) ?? medios.find((m) => m.codigo === 'postnet');
const catGasto = (n) => s.categorias.listar('gasto').find((c) => c.nombre === n);

// Popularidad de cada producto (peso relativo) y cantidades típicas.
const POPULARES = {
  'Carne picada común': 10,
  'Asado de tira': 9,
  'Pollo entero': 8,
  'Milanesa de nalga': 7,
  Vacío: 6,
  Nalga: 6,
  'Pata muslo': 6,
  'Chorizo puro cerdo': 6,
  'Pechuga de pollo': 5,
  Cuadrada: 4,
  Paleta: 4,
  'Bife de chorizo': 4,
  'Carne picada especial': 4,
  'Milanesa de pollo': 4,
  'Bondiola de cerdo': 3,
  'Matambre vacuno': 2,
  Morcilla: 3,
  'Carbón 4 kg': 3,
  'Huevos maple x30': 2,
};
const catalogo = productos.map((p) => ({ producto: p, peso: POPULARES[p.nombre] ?? 1 }));

/** Un ítem al azar, solo de productos con stock suficiente (no se vende lo que no hay). */
function itemAleatorio() {
  for (let intento = 0; intento < 20; intento++) {
    const { producto } = elegirPonderado(catalogo);
    const p = s.productos.obtener(producto.id);
    const cantidad = p.unidad === 'unidad' ? entre(1, 2) : Math.round(entre(250, 1600) / 5) * 5;
    if (p.stock_actual < cantidad) continue;
    if (p.unidad === 'unidad')
      return {
        producto_id: p.id,
        cantidad,
        origen: p.codigo_barras ? 'escaneo' : 'busqueda',
        codigo_leido: p.codigo_barras,
      };
    return { producto_id: p.id, cantidad, origen: p.plu && azar() < 0.7 ? 'balanza' : 'busqueda' };
  }
  return { origen: 'generico', descripcion: 'Varios', importe: entre(5, 40) * 10000 };
}

async function venta() {
  const items = Array.from({ length: entre(1, 3) }, itemAleatorio);
  if (azar() < 0.04) items.push({ origen: 'generico', descripcion: 'Varios', importe: entre(5, 40) * 10000 });
  const descuento = azar() < 0.05 ? { tipo: 'porcentaje', valor: elegir([500, 1000]) } : null;
  const calc = s.ventas.calcular({ items, descuento, pagos: [] });
  const total = calc.totales.total;
  const r = azar();
  let pagos;
  if (r < 0.45) pagos = [{ medio_pago_id: medio('efectivo').id, monto: Math.ceil(total / 100000) * 100000 }];
  else if (r < 0.65) pagos = [{ medio_pago_id: medio('debito').id, monto: total }];
  else if (r < 0.78) pagos = [{ medio_pago_id: medio('qr').id, monto: total }];
  else if (r < 0.88) pagos = [{ medio_pago_id: medio('transferencia').id, monto: total }];
  else if (r < 0.94) pagos = [{ medio_pago_id: medio('credito').id, monto: total }];
  else {
    const parte = Math.round(total * 0.6);
    pagos = [
      { medio_pago_id: medio('debito').id, monto: parte },
      { medio_pago_id: medio('efectivo').id, monto: Math.ceil((total - parte) / 100000) * 100000 },
    ];
  }
  return s.ventas.cobrar({ items, descuento, pagos }, { autorizado: true });
}

let totalVentas = 0;
let anuladas = 0;
console.log(`Cargando ${semanas} semanas de datos en ${join(dataDir, 'carniceria.db')}…`);

for (let d = new Date(inicio); d <= hoy; d.setDate(d.getDate() + 1)) {
  const dia = new Date(d);
  const diaSemana = dia.getDay();
  const esHoy = dia.getTime() === hoy.getTime();
  if (diaSemana === 0) continue; // domingo cerrado

  // Mercadería: media res lunes y jueves; pollo martes y viernes; cerdo miércoles.
  fijar(dia, 7, 0);
  for (let i = 0; i < (diaSemana === 1 ? 2 : diaSemana === 4 ? 1 : 0); i++) {
    const peso = entre(105000, 125000);
    s.mercaderia.ingresoDesposte({
      plantilla_id: plantilla('Media res').id,
      peso_total: peso,
      costo_total: Math.round((peso * 690000) / 1000 / 1000) * 1000,
      proveedor_id: prov('Vacuno').id,
      compra: { numero_comprobante: `A-0003-${String(entre(10000, 99999)).padStart(8, '0')}` },
    });
  }
  if (diaSemana === 3) {
    const peso = entre(70000, 85000);
    s.mercaderia.ingresoDesposte({
      plantilla_id: plantilla('Cerdo').id,
      peso_total: peso,
      costo_total: Math.round((peso * 520000) / 1000 / 1000) * 1000,
      proveedor_id: prov('Cerdo').id,
      compra: { numero_comprobante: `A-0001-${String(entre(10000, 99999)).padStart(8, '0')}` },
    });
  }
  if (diaSemana === 2 || diaSemana === 5) {
    const pollo = porNombre('Pollo entero');
    s.mercaderia.ingresoDirecto({
      proveedor_id: prov('Pollo').id,
      items: [
        { producto_id: pollo.id, cantidad: entre(60000, 90000), costo_unitario: 290000 },
        {
          producto_id: porNombre('Pechuga de pollo').id,
          cantidad: entre(15000, 25000),
          costo_unitario: 550000,
        },
        { producto_id: porNombre('Pata muslo').id, cantidad: entre(15000, 25000), costo_unitario: 340000 },
      ],
      compra: { numero_comprobante: `B-0002-${String(entre(1000, 9999)).padStart(8, '0')}` },
    });
  }
  if (diaSemana === 2) {
    // Achuras, embutidos y elaborados del frigorífico
    const items = [
      ['Chorizo puro cerdo', 15000, 25000],
      ['Morcilla', 6000, 10000],
      ['Salchicha parrillera', 4000, 8000],
      ['Chorizo colorado', 3000, 5000],
      ['Chinchulines', 4000, 7000],
      ['Mollejas', 2000, 4000],
      ['Riñón', 2000, 4000],
      ['Hígado', 3000, 6000],
      ['Milanesa de nalga', 15000, 25000],
      ['Milanesa de pollo', 10000, 18000],
      ['Suprema', 6000, 10000],
      ['Alitas de pollo', 4000, 8000],
    ].map(([n, min, max]) => ({
      producto_id: porNombre(n).id,
      cantidad: entre(min, max),
      costo_unitario: porNombre(n).costo,
    }));
    s.mercaderia.ingresoDirecto({
      proveedor_id: prov('Vacuno').id,
      items,
      compra: { numero_comprobante: `A-0003-${String(entre(10000, 99999)).padStart(8, '0')}` },
    });
  }
  if (diaSemana === 1 && azar() < 0.7) {
    s.mercaderia.ingresoDirecto({
      proveedor_id: prov('Almacén').id,
      items: ['Carbón 4 kg', 'Sal gruesa 1 kg', 'Huevos maple x30', 'Pan rallado 500 g'].map((n) => ({
        producto_id: porNombre(n).id,
        cantidad: entre(10, 30),
        costo_unitario: porNombre(n).costo,
      })),
      compra: { numero_comprobante: `X-${entre(1000, 9999)}` },
    });
  }

  // Apertura y ventas
  fijar(dia, 8, 0);
  s.caja.abrir({ fondo_inicial: 2000000 });
  const cantidad = esHoy ? entre(12, 18) : diaSemana === 6 ? entre(70, 90) : entre(42, 60);
  const ventasDia = [];
  for (let i = 0; i < cantidad; i++) {
    const manana = i < cantidad * 0.6;
    const minutos = manana ? entre(8 * 60 + 15, 13 * 60 + 20) : entre(17 * 60, 20 * 60 + 20);
    fijar(dia, Math.floor(minutos / 60), minutos % 60);
    if (esHoy && actual > new Date()) break;
    const r = await venta();
    ventasDia.push(r.venta_id);
    totalVentas += 1;
  }
  if (ventasDia.length > 5 && azar() < 0.3) {
    fijar(dia, 13, 30);
    await s.ventas.anular(
      elegir(ventasDia),
      {
        motivo: elegir(['Error de carga', 'El cliente se arrepintió', 'Cobro duplicado']),
        codigo: CODIGO_ANULACION_INICIAL,
      },
      { autorizado: true },
    );
    anuladas += 1;
  }

  // Gastos y pagos
  fijar(dia, 12, 0);
  if (dia.getDate() <= 7 && diaSemana === 1)
    s.gastos.crear({
      categoria_id: catGasto('Alquiler').id,
      monto: 85000000,
      medio_pago_id: medio('transferencia').id,
      nota: 'Alquiler del local',
    });
  if (diaSemana === 6)
    s.gastos.crear({
      categoria_id: catGasto('Sueldos').id,
      monto: 22000000,
      medio_pago_id: medio('efectivo').id,
      nota: 'Sueldo semanal ayudante',
    });
  if (azar() < 0.25)
    s.gastos.crear({
      categoria_id: catGasto('Insumos').id,
      monto: entre(8, 40) * 100000,
      medio_pago_id: medio('efectivo').id,
      nota: elegir(['Bolsas', 'Papel para envolver', 'Rollo de etiquetas', 'Detergente']),
    });
  if (dia.getDate() === 10)
    s.gastos.crear({
      categoria_id: catGasto('Luz').id,
      monto: 18500000,
      medio_pago_id: medio('debito').id,
      nota: 'Factura de luz',
    });
  if (dia.getDate() === 15)
    s.gastos.crear({
      categoria_id: catGasto('Impuestos').id,
      monto: 9800000,
      medio_pago_id: medio('transferencia').id,
      nota: 'Monotributo',
    });
  if (diaSemana === 5) {
    for (const p of s.proveedores.listar().filter((x) => x.saldo > 0)) {
      const monto = Math.round((p.saldo * elegir([0.5, 0.7, 1])) / 100000) * 100000;
      if (monto > 0)
        s.proveedores.registrarPago({
          proveedor_id: p.id,
          monto: Math.min(monto, p.saldo),
          medio_pago_id: medio('transferencia').id,
          notas: 'Pago semanal',
        });
    }
  }
  if (azar() < 0.15) {
    const p = elegir(productos.filter((x) => x.unidad === 'kg'));
    s.stock.ajustar(p.id, {
      tipo: 'merma',
      cantidad: entre(200, 1500),
      motivo: elegir(['Recorte', 'Se echó a perder', 'Grasa descartada']),
    });
  }

  // Cierre (hoy la caja queda abierta)
  if (!esHoy) {
    fijar(dia, 20, 45);
    const res = s.caja.resumen(s.caja.abierta().id);
    const contados = res.por_medio.map((m) => ({
      medio_pago_id: m.medio_pago_id,
      contado: Math.max(0, m.esperado + (m.es_efectivo && azar() < 0.2 ? entre(-5, 3) * 10000 : 0)),
    }));
    s.caja.cerrar({ contados, observaciones: null });
  }
}

s.respaldos.crearSincronico = crearRespaldo;
actual = new Date();
const integridad = s.stock.verificarIntegridad();
console.log(
  `Listo: ${productos.length} productos, ${totalVentas} ventas (${anuladas} anuladas), ${proveedores.length} proveedores.`,
);
console.log(
  `Integridad de stock: ${integridad.ok ? 'OK' : 'CON DIFERENCIAS'}. PIN del dueño: 1234 (cambialo en Configuración › Seguridad).`,
);
ctx.cerrar();
