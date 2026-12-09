import { sql } from '../db/conexion.js';
import { escaparLike, normalizar } from '../lib/texto.js';

const SELECT = `SELECT p.*, c.nombre AS categoria FROM productos p LEFT JOIN categorias c ON c.id = p.categoria_id`;

export const obtener = (db, id) => sql(db, `${SELECT} WHERE p.id = ?`).get(id);
export const porCodigoBarras = (db, codigo) => sql(db, `${SELECT} WHERE p.codigo_barras = ?`).get(codigo);
export const porPlu = (db, plu) => sql(db, `${SELECT} WHERE p.plu = ?`).get(plu);
export const porNombre = (db, nombre) =>
  sql(db, `${SELECT} WHERE p.nombre_busqueda = ? ORDER BY p.id LIMIT 1`).get(normalizar(nombre));

export function listar(db, { texto, categoria_id, activo, stock_bajo, limite = 5000, desde = 0 } = {}) {
  const condiciones = [];
  const params = {};
  if (texto) {
    condiciones.push(
      `(p.nombre_busqueda LIKE @texto ESCAPE '\\' OR p.codigo_barras = @exacto OR CAST(p.plu AS TEXT) = @exacto)`,
    );
    params.texto = `%${escaparLike(normalizar(texto))}%`;
    params.exacto = String(texto).trim();
  }
  if (categoria_id) {
    condiciones.push('p.categoria_id = @categoria_id');
    params.categoria_id = categoria_id;
  }
  if (activo !== undefined) {
    condiciones.push('p.activo = @activo');
    params.activo = activo ? 1 : 0;
  }
  if (stock_bajo) condiciones.push('p.stock_actual <= p.stock_minimo');
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  params.limite = limite;
  params.desde = desde;
  return db.prepare(`${SELECT} ${where} ORDER BY p.nombre_busqueda LIMIT @limite OFFSET @desde`).all(params);
}

/** Búsqueda para la caja: prioriza los que empiezan con el texto. */
export function buscar(db, texto, limite = 12) {
  const n = normalizar(texto);
  return sql(
    db,
    `${SELECT} WHERE p.activo = 1 AND (p.nombre_busqueda LIKE @contiene ESCAPE '\\' OR p.codigo_barras = @exacto OR CAST(p.plu AS TEXT) = @exacto)
     ORDER BY (p.nombre_busqueda LIKE @empieza ESCAPE '\\') DESC, p.nombre_busqueda LIMIT @limite`,
  ).all({
    contiene: `%${escaparLike(n)}%`,
    empieza: `${escaparLike(n)}%`,
    exacto: String(texto).trim(),
    limite,
  });
}

export const insertar = (db, p) =>
  sql(
    db,
    `INSERT INTO productos (nombre, nombre_busqueda, codigo_barras, plu, categoria_id, unidad, precio, costo, stock_minimo, stock_actual, activo, creado_en, actualizado_en, alicuota_iva, iva_confirmado)
     VALUES (@nombre, @nombre_busqueda, @codigo_barras, @plu, @categoria_id, @unidad, @precio, @costo, @stock_minimo, 0, @activo, @fecha, @fecha, @alicuota_iva, @iva_confirmado)`,
  ).run({ alicuota_iva: 4, iva_confirmado: 0, ...p, nombre_busqueda: normalizar(p.nombre) }).lastInsertRowid;

export const actualizar = (db, id, p) =>
  sql(
    db,
    `UPDATE productos SET nombre = @nombre, nombre_busqueda = @nombre_busqueda, codigo_barras = @codigo_barras, plu = @plu,
       categoria_id = @categoria_id, unidad = @unidad, precio = @precio, costo = @costo, stock_minimo = @stock_minimo,
       activo = @activo, actualizado_en = @fecha, alicuota_iva = @alicuota_iva, iva_confirmado = @iva_confirmado WHERE id = @id`,
  ).run({ alicuota_iva: 4, iva_confirmado: 0, ...p, nombre_busqueda: normalizar(p.nombre), id });

/** Fija la alícuota de IVA de los productos de una categoría (o de los sin categoría) y los marca como confirmados. */
export const confirmarIvaPorCategoria = (db, categoriaId, alicuota, fecha) =>
  sql(
    db,
    `UPDATE productos SET alicuota_iva = @alicuota, iva_confirmado = 1, actualizado_en = @fecha
     WHERE ${categoriaId == null ? 'categoria_id IS NULL' : 'categoria_id = @categoria_id'}`,
  ).run({ alicuota, fecha, ...(categoriaId == null ? {} : { categoria_id: categoriaId }) }).changes;

export const resumenIva = (db) =>
  sql(
    db,
    `SELECT p.categoria_id, COALESCE(c.nombre, 'Sin categoría') AS categoria, COUNT(*) AS productos,
       SUM(CASE WHEN p.iva_confirmado = 1 THEN 1 ELSE 0 END) AS confirmados,
       MIN(p.alicuota_iva) AS alicuota_min, MAX(p.alicuota_iva) AS alicuota_max
     FROM productos p LEFT JOIN categorias c ON c.id = p.categoria_id WHERE p.activo = 1
     GROUP BY p.categoria_id ORDER BY categoria COLLATE NOCASE`,
  ).all();

export const actualizarPrecio = (db, id, precio, fecha) =>
  sql(db, 'UPDATE productos SET precio = ?, actualizado_en = ? WHERE id = ?').run(precio, fecha, id);

export const actualizarCosto = (db, id, costo, fecha) =>
  sql(db, 'UPDATE productos SET costo = ?, actualizado_en = ? WHERE id = ?').run(costo, fecha, id);

/** Suma `delta` al stock y devuelve el stock resultante. */
export const sumarStock = (db, id, delta) =>
  sql(db, 'UPDATE productos SET stock_actual = stock_actual + ? WHERE id = ? RETURNING stock_actual')
    .pluck()
    .get(delta, id);

export const insertarHistorialPrecio = (db, h) =>
  sql(
    db,
    `INSERT INTO historial_precios (producto_id, fecha, precio_anterior, precio_nuevo, costo_anterior, costo_nuevo, motivo, lote_id)
     VALUES (@producto_id, @fecha, @precio_anterior, @precio_nuevo, @costo_anterior, @costo_nuevo, @motivo, @lote_id)`,
  ).run({
    costo_anterior: null,
    costo_nuevo: null,
    lote_id: null,
    precio_anterior: null,
    precio_nuevo: null,
    ...h,
  });

export const historialPrecios = (db, productoId) =>
  sql(db, 'SELECT * FROM historial_precios WHERE producto_id = ? ORDER BY id DESC LIMIT 200').all(productoId);

export const insertarLote = (db, l) =>
  sql(
    db,
    'INSERT INTO lotes_precios (fecha, descripcion, cantidad_productos) VALUES (@fecha, @descripcion, @cantidad_productos)',
  ).run(l).lastInsertRowid;

export const listarLotes = (db) => sql(db, 'SELECT * FROM lotes_precios ORDER BY id DESC LIMIT 100').all();

export const contar = (db) => sql(db, 'SELECT COUNT(*) FROM productos').pluck().get();
