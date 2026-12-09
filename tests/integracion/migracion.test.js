// La migración 005 sobre una COPIA de la base real (la que se guardó en el backup): mismos conteos, mismos totales,
// reportes de una semana vieja idénticos, facturas C históricas idénticas y correrla dos veces no cambia nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { abrirBase } from '../../src/db/conexion.js';
import { crearContexto } from '../../src/contexto.js';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const carpetaBackups = dirname(raiz);
const backup = existsSync(carpetaBackups)
  ? readdirSync(carpetaBackups)
      .filter((n) => n.startsWith('backup_pre_RI_'))
      .sort()
      .at(-1)
  : null;
const hayBackup = backup && existsSync(join(carpetaBackups, backup, 'conteos_antes.json'));
const opciones = hayBackup
  ? {}
  : { skip: 'omitido: no hay un backup_pre_RI_* junto al proyecto (se genera en el paso 1)' };

function copiaDeLaBase() {
  const dir = mkdtempSync(join(tmpdir(), 'migracion-'));
  copyFileSync(join(carpetaBackups, backup, 'db', 'carniceria.db'), join(dir, 'carniceria.db'));
  return dir;
}
const antes = hayBackup
  ? JSON.parse(readFileSync(join(carpetaBackups, backup, 'conteos_antes.json'), 'utf8'))
  : null;

const conteos = (db) =>
  Object.fromEntries(
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all()
      .map(({ name }) => [name, db.prepare(`SELECT COUNT(*) n FROM "${name}"`).get().n]),
  );

test(
  'migración: mismos conteos y totales que conteos_antes.json (y solo se agregan tablas nuevas)',
  opciones,
  () => {
    const dir = copiaDeLaBase();
    const db = abrirBase(join(dir, 'carniceria.db'));
    const despues = conteos(db);
    for (const [tabla, n] of Object.entries(antes.conteos)) {
      if (tabla === 'esquema_version') continue; // suma las migraciones nuevas
      assert.equal(despues[tabla], n, `tabla ${tabla}`);
    }
    const q = (s) => db.prepare(s).get().n;
    const t = antes.totales;
    assert.equal(
      q("SELECT COALESCE(SUM(total),0) n FROM ventas WHERE estado='completada'"),
      t.ventas_completadas_total,
    );
    assert.equal(
      q("SELECT COALESCE(SUM(total),0) n FROM ventas WHERE estado='anulada'"),
      t.ventas_anuladas_total,
    );
    assert.equal(q('SELECT COALESCE(SUM(monto),0) n FROM venta_pagos'), t.pagos_total);
    assert.equal(
      q("SELECT COUNT(*) n FROM comprobantes WHERE estado='autorizado'"),
      t.comprobantes_autorizados,
    );
    assert.equal(q('SELECT COALESCE(SUM(importe_total),0) n FROM comprobantes'), t.comprobantes_importe);
    assert.equal(q('SELECT COALESCE(SUM(stock_actual),0) n FROM productos'), t.stock_total);
    assert.equal(q('SELECT COALESCE(SUM(monto),0) n FROM caja_movimientos'), t.movimientos_caja_total);
    assert.equal(q('SELECT COALESCE(SUM(total),0) n FROM compras'), t.compras_total);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    // Los productos existentes quedan con 10,5 % "sin confirmar".
    assert.equal(
      q('SELECT COUNT(*) n FROM productos WHERE alicuota_iva = 4 AND iva_confirmado = 0'),
      antes.conteos.productos,
    );
    db.close();
  },
);

test(
  'migración: las facturas C históricas quedan idénticas y la migración corrida dos veces no cambia nada',
  opciones,
  () => {
    const original = new Database(join(carpetaBackups, backup, 'db', 'carniceria.db'), { readonly: true });
    const columnasViejas =
      'id, venta_id, clase, tipo_comprobante, letra, punto_venta, numero, fecha_emision, cae, cae_vencimiento, importe_total, importe_neto, importe_iva, receptor_tipo_doc, receptor_nro_doc, receptor_nombre, receptor_condicion_iva, estado, simulado, comprobante_asociado_id, qr_datos, respuesta, error, creado_en';
    const sacarFacturas = (d) => d.prepare(`SELECT ${columnasViejas} FROM comprobantes ORDER BY id`).all();
    const facturasAntes = sacarFacturas(original);
    original.close();

    const dir = copiaDeLaBase();
    const ruta = join(dir, 'carniceria.db');
    let db = abrirBase(ruta);
    const tras1 = JSON.stringify({
      c: conteos(db),
      f: sacarFacturas(db),
      v: db.prepare('SELECT MAX(version) v FROM esquema_version').get(),
    });
    assert.deepEqual(sacarFacturas(db), facturasAntes, 'las facturas C históricas son idénticas');
    db.close();
    db = abrirBase(ruta); // segunda vez: no vuelve a aplicar nada
    const tras2 = JSON.stringify({
      c: conteos(db),
      f: sacarFacturas(db),
      v: db.prepare('SELECT MAX(version) v FROM esquema_version').get(),
    });
    assert.equal(tras2, tras1);
    db.close();
  },
);

test('migración: el reporte de una semana vieja da lo mismo antes y después', opciones, () => {
  const original = new Database(join(carpetaBackups, backup, 'db', 'carniceria.db'), { readonly: true });
  const desde = '2026-11-02';
  const hasta = '2026-11-08';
  const esperado = original
    .prepare(
      "SELECT COUNT(*) cantidad, COALESCE(SUM(total),0) total FROM ventas WHERE estado='completada' AND fecha >= ? AND fecha < '2026-11-09'",
    )
    .get(desde);
  const gastos = original
    .prepare('SELECT COALESCE(SUM(monto),0) n FROM gastos WHERE fecha >= ? AND fecha < ?')
    .get(desde, '2026-11-09').n;
  original.close();

  const dir = copiaDeLaBase();
  const ctx = crearContexto({ dataDir: dir });
  const r = ctx.servicios.balance.rango(desde, hasta);
  assert.equal(r.totales.cantidad_ventas, esperado.cantidad);
  assert.equal(r.totales.ventas, esperado.total);
  assert.equal(r.totales.gastos, gastos);
  ctx.cerrar();
});
