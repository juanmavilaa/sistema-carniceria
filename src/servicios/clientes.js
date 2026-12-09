import { sql } from '../db/conexion.js';
import { ErrorNegocio, noEncontrado } from '../lib/errores.js';
import { cuitValido, limpiarCuit } from '../lib/cuit.js';

const CONDICIONES = ['responsable_inscripto', 'monotributo'];

/** Clientes para Factura A: carga manual por CUIT (el CUIT se valida con su dígito verificador). */
export function crearServicioClientes(ctx) {
  const db = () => ctx.db;

  function normalizar(datos) {
    const cuit = limpiarCuit(datos.cuit);
    if (!cuitValido(cuit)) throw new ErrorNegocio('El CUIT no es válido: revisá los 11 números.');
    const razon = String(datos.razon_social ?? '').trim();
    if (!razon) throw new ErrorNegocio('Escribí la razón social o el nombre del cliente.');
    if (!CONDICIONES.includes(datos.condicion_iva))
      throw new ErrorNegocio('La condición frente al IVA debe ser Responsable Inscripto o Monotributo.');
    return {
      cuit,
      razon_social: razon.slice(0, 120),
      condicion_iva: datos.condicion_iva,
      domicilio: datos.domicilio ? String(datos.domicilio).trim().slice(0, 200) : null,
      email: datos.email ? String(datos.email).trim().slice(0, 120) : null,
    };
  }

  const porId = (id) => sql(db(), 'SELECT * FROM clientes WHERE id = ?').get(id);
  const porCuit = (cuit) => sql(db(), 'SELECT * FROM clientes WHERE cuit = ?').get(limpiarCuit(cuit));

  function buscar(texto = '') {
    const q = String(texto).trim();
    if (!q)
      return sql(
        db(),
        'SELECT * FROM clientes WHERE activo = 1 ORDER BY razon_social COLLATE NOCASE LIMIT 50',
      ).all();
    return sql(
      db(),
      `SELECT * FROM clientes WHERE activo = 1 AND (cuit LIKE @c OR razon_social LIKE @n)
       ORDER BY razon_social COLLATE NOCASE LIMIT 50`,
    ).all({ c: `${limpiarCuit(q)}%`, n: `%${q}%` });
  }

  function crear(datos) {
    const d = normalizar(datos);
    if (porCuit(d.cuit)) throw new ErrorNegocio('Ya hay un cliente con ese CUIT.', { estado: 409 });
    const id = Number(
      sql(
        db(),
        `INSERT INTO clientes (cuit, razon_social, condicion_iva, domicilio, email, creado_en)
         VALUES (@cuit, @razon_social, @condicion_iva, @domicilio, @email, @creado_en)`,
      ).run({ ...d, creado_en: ctx.ahora() }).lastInsertRowid,
    );
    return porId(id);
  }

  function actualizar(id, datos) {
    const actual = porId(id);
    if (!actual) throw noEncontrado('el cliente');
    const d = normalizar({ ...actual, ...datos });
    sql(
      db(),
      `UPDATE clientes SET cuit = @cuit, razon_social = @razon_social, condicion_iva = @condicion_iva,
         domicilio = @domicilio, email = @email, activo = @activo WHERE id = @id`,
    ).run({ ...d, activo: datos.activo === false ? 0 : 1, id });
    return porId(id);
  }

  /** Alta o actualización silenciosa por CUIT (cuando se factura A a alguien nuevo). Devuelve el id. */
  function guardarPorCuit(datos) {
    const d = normalizar(datos);
    const existente = porCuit(d.cuit);
    if (existente) {
      if (existente.razon_social !== d.razon_social || existente.condicion_iva !== d.condicion_iva)
        sql(db(), 'UPDATE clientes SET razon_social = ?, condicion_iva = ? WHERE id = ?').run(
          d.razon_social,
          d.condicion_iva,
          existente.id,
        );
      return existente.id;
    }
    return crear(d).id;
  }

  return { buscar, crear, actualizar, porCuit, obtener: porId, guardarPorCuit };
}
