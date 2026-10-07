import { sql } from '../db/conexion.js';

const SELECT = `SELECT g.*, c.nombre AS categoria, mp.nombre AS medio FROM gastos g
  JOIN categorias c ON c.id = g.categoria_id JOIN medios_pago mp ON mp.id = g.medio_pago_id`;

export const obtener = (db, id) => sql(db, `${SELECT} WHERE g.id = ?`).get(id);

export const insertar = (db, g) =>
  sql(
    db,
    `INSERT INTO gastos (fecha, categoria_id, monto, medio_pago_id, nota, caja_movimiento_id, creado_en)
     VALUES (@fecha, @categoria_id, @monto, @medio_pago_id, @nota, @caja_movimiento_id, @creado_en)`,
  ).run(g).lastInsertRowid;

export const listar = (db, { desde, hasta, categoria_id, limite }) =>
  db
    .prepare(
      `${SELECT} WHERE g.fecha >= @desde AND g.fecha < @hasta ${categoria_id ? 'AND g.categoria_id = @categoria_id' : ''}
       ORDER BY g.fecha DESC, g.id DESC LIMIT @limite`,
    )
    .all({ desde, hasta, categoria_id, limite });

export const eliminar = (db, id) => sql(db, 'DELETE FROM gastos WHERE id = ?').run(id);
