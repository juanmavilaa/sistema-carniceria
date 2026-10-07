// Catálogo de ejemplo de una carnicería de barrio argentina (precios orientativos, en pesos).

export const PRODUCTOS_EJEMPLO = [
  // [nombre, categoría, unidad, precio $, costo $, PLU, código de barras, stock mínimo]
  ['Asado de tira', 'Vacuno', 'kg', 13900, 9800, 1, null, 8],
  ['Vacío', 'Vacuno', 'kg', 15900, 11200, 2, null, 5],
  ['Matambre vacuno', 'Vacuno', 'kg', 14900, 10400, 3, null, 3],
  ['Bife de chorizo', 'Vacuno', 'kg', 18900, 13300, 4, null, 4],
  ['Ojo de bife', 'Vacuno', 'kg', 19900, 14000, 5, null, 3],
  ['Lomo', 'Vacuno', 'kg', 24900, 17500, 6, null, 2],
  ['Nalga', 'Vacuno', 'kg', 16900, 11900, 7, null, 5],
  ['Cuadrada', 'Vacuno', 'kg', 15500, 10900, 8, null, 4],
  ['Peceto', 'Vacuno', 'kg', 17500, 12300, 9, null, 3],
  ['Colita de cuadril', 'Vacuno', 'kg', 17900, 12600, 10, null, 3],
  ['Cuadril', 'Vacuno', 'kg', 16500, 11600, 11, null, 4],
  ['Tapa de asado', 'Vacuno', 'kg', 12900, 9000, 12, null, 3],
  ['Falda', 'Vacuno', 'kg', 8900, 6200, 13, null, 3],
  ['Osobuco', 'Vacuno', 'kg', 7900, 5500, 14, null, 3],
  ['Carne picada común', 'Vacuno', 'kg', 8500, 5900, 15, null, 8],
  ['Carne picada especial', 'Vacuno', 'kg', 11900, 8300, 16, null, 5],
  ['Paleta', 'Vacuno', 'kg', 12500, 8700, 17, null, 4],
  ['Roast beef', 'Vacuno', 'kg', 11500, 8000, 18, null, 3],
  ['Bola de lomo', 'Vacuno', 'kg', 15900, 11100, 19, null, 3],
  ['Entraña', 'Vacuno', 'kg', 18500, 13000, 20, null, 2],
  ['Bondiola de cerdo', 'Cerdo', 'kg', 11900, 8200, 31, null, 3],
  ['Matambre de cerdo', 'Cerdo', 'kg', 12900, 8900, 32, null, 3],
  ['Pechito de cerdo', 'Cerdo', 'kg', 9900, 6800, 33, null, 3],
  ['Carré de cerdo', 'Cerdo', 'kg', 10900, 7500, 34, null, 3],
  ['Costilla de cerdo', 'Cerdo', 'kg', 9500, 6500, 35, null, 3],
  ['Solomillo de cerdo', 'Cerdo', 'kg', 13900, 9600, 36, null, 2],
  ['Pollo entero', 'Pollo', 'kg', 4200, 2900, 41, null, 10],
  ['Pechuga de pollo', 'Pollo', 'kg', 7900, 5500, 42, null, 5],
  ['Pata muslo', 'Pollo', 'kg', 4900, 3400, 43, null, 5],
  ['Alitas de pollo', 'Pollo', 'kg', 3500, 2400, 44, null, 3],
  ['Suprema', 'Pollo', 'kg', 9500, 6600, 45, null, 4],
  ['Milanesa de pollo', 'Pollo', 'kg', 9900, 6900, 46, null, 4],
  ['Milanesa de nalga', 'Vacuno', 'kg', 17900, 12500, 21, null, 4],
  ['Chinchulines', 'Achuras', 'kg', 6900, 4800, 51, null, 2],
  ['Mollejas', 'Achuras', 'kg', 22900, 16000, 52, null, 1],
  ['Riñón', 'Achuras', 'kg', 4500, 3100, 53, null, 1],
  ['Hígado', 'Achuras', 'kg', 3900, 2700, 54, null, 2],
  ['Chorizo puro cerdo', 'Embutidos', 'kg', 8900, 6200, 61, null, 5],
  ['Morcilla', 'Embutidos', 'kg', 6900, 4800, 62, null, 3],
  ['Salchicha parrillera', 'Embutidos', 'kg', 7900, 5500, 63, null, 3],
  ['Chorizo colorado', 'Embutidos', 'kg', 9500, 6600, 64, null, 2],
  ['Carbón 4 kg', 'Almacén', 'unidad', 5500, 3800, null, '7790001000019', 10],
  ['Sal gruesa 1 kg', 'Almacén', 'unidad', 1200, 750, null, '7790001000026', 10],
  ['Chimichurri casero 250 g', 'Almacén', 'unidad', 3500, 2000, null, '7790001000033', 6],
  ['Huevos maple x30', 'Almacén', 'unidad', 7500, 5600, null, '7790001000040', 5],
  ['Pan rallado 500 g', 'Almacén', 'unidad', 1900, 1200, null, '7790001000057', 6],
  ['Leña 10 kg', 'Almacén', 'unidad', 6500, 4300, null, '7790001000064', 5],
  ['Provoleta 400 g', 'Almacén', 'unidad', 6900, 4900, null, '7790001000071', 4],
];

/** Plantillas de desposte de ejemplo: [nombre, merma %, [[producto, %], ...]]. Rendimientos orientativos. */
export const PLANTILLAS_EJEMPLO = [
  [
    'Media res',
    8,
    [
      ['Asado de tira', 12],
      ['Vacío', 5],
      ['Matambre vacuno', 2],
      ['Bife de chorizo', 6],
      ['Ojo de bife', 3],
      ['Lomo', 2],
      ['Nalga', 7],
      ['Cuadrada', 5],
      ['Peceto', 2],
      ['Colita de cuadril', 1.5],
      ['Cuadril', 4],
      ['Tapa de asado', 2.5],
      ['Falda', 6],
      ['Osobuco', 5],
      ['Carne picada común', 16],
      ['Paleta', 7],
      ['Bola de lomo', 4],
      ['Entraña', 1],
      ['Roast beef', 1],
    ],
  ],
  [
    'Cerdo',
    12,
    [
      ['Bondiola de cerdo', 10],
      ['Matambre de cerdo', 6],
      ['Pechito de cerdo', 20],
      ['Carré de cerdo', 18],
      ['Costilla de cerdo', 14],
      ['Solomillo de cerdo', 4],
      ['Chorizo puro cerdo', 16],
    ],
  ],
  [
    'Pollo',
    10,
    [
      ['Pechuga de pollo', 38],
      ['Pata muslo', 42],
      ['Alitas de pollo', 10],
    ],
  ],
];

export const PROVEEDORES_EJEMPLO = [
  {
    razon_social: 'Frigorífico Don Luis S.A.',
    cuit: '30-71234567-1',
    telefono: '11 4555-1234',
    rubro: 'Vacuno',
  },
  { razon_social: 'Granja Los Aromos', cuit: '20-28765432-5', telefono: '11 3333-9876', rubro: 'Pollo' },
  {
    razon_social: 'Porcinos del Sur S.R.L.',
    cuit: '30-70987654-2',
    telefono: '11 4777-2222',
    rubro: 'Cerdo',
  },
  { razon_social: 'Distribuidora El Almacén', cuit: '', telefono: '11 5000-4321', rubro: 'Almacén' },
];

/** Carga el catálogo de ejemplo (categorías, productos con stock, plantillas y proveedores). */
export function cargarCatalogoEjemplo(ctx, { conStock = true } = {}) {
  const s = ctx.servicios;
  ctx.db.transaction(() => {
    const ids = {};
    for (const [nombre, categoria, unidad, precio, costo, plu, codigo, minimo] of PRODUCTOS_EJEMPLO) {
      const existente = s.productos.listar({ texto: nombre }).find((p) => p.nombre === nombre);
      if (existente) {
        ids[nombre] = existente.id;
        continue;
      }
      const cat = s.categorias.obtenerOCrear('producto', categoria);
      const p = s.productos.crear({
        nombre,
        categoria_id: cat.id,
        unidad,
        precio: precio * 100,
        costo: costo * 100,
        plu,
        codigo_barras: codigo,
        stock_minimo: unidad === 'kg' ? minimo * 1000 : minimo,
        stock_inicial: conStock ? (unidad === 'kg' ? minimo * 3000 : minimo * 3) : 0,
      });
      ids[nombre] = p.id;
    }
    for (const [nombre, merma, cortes] of PLANTILLAS_EJEMPLO) {
      if (s.mercaderia.listarPlantillas().some((p) => p.nombre === nombre)) continue;
      s.mercaderia.crearPlantilla({
        nombre,
        merma: merma * 100,
        cortes: cortes.map(([producto, pct]) => ({
          producto_id: ids[producto],
          porcentaje: Math.round(pct * 100),
        })),
      });
    }
    for (const prov of PROVEEDORES_EJEMPLO) {
      if (s.proveedores.listar().some((p) => p.razon_social === prov.razon_social)) continue;
      s.proveedores.crear(prov);
    }
  })();
}
