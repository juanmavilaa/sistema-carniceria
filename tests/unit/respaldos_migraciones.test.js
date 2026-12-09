import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { crearProducto, limpiarTemporales, nuevoContexto } from '../ayudantes/contexto.js';
import { abrirBase } from '../../src/db/conexion.js';
import { migracionesDisponibles, migrar } from '../../src/db/migrador.js';
import { crearContexto } from '../../src/contexto.js';

after(limpiarTemporales);

test('migraciones desde base vacía y arranque con base existente', () => {
  const dir = mkdtempSync(join(tmpdir(), 'carniceria-mig-'));
  const ruta = join(dir, 'base.db');
  const db = abrirBase(ruta);
  const versiones = db.prepare('SELECT version FROM esquema_version ORDER BY version').pluck().all();
  assert.deepEqual(
    versiones,
    migracionesDisponibles().map((m) => m.version),
  );
  assert.equal(db.pragma('journal_mode', { simple: true }), 'wal');
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  const tablas = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all();
  for (const t of [
    'comprobantes',
    'plantillas_desposte',
    'ventas',
    'caja_arqueos',
    'auditoria',
    'configuracion',
  ])
    assert.ok(tablas.includes(t), t);
  db.prepare("INSERT INTO configuracion VALUES ('x', '1')").run();
  db.close();
  const otra = abrirBase(ruta);
  assert.deepEqual(migrar(otra), [], 'no vuelve a aplicar migraciones');
  assert.equal(
    otra.prepare("SELECT valor FROM configuracion WHERE clave = 'x'").pluck().get(),
    '1',
    'conserva datos',
  );
  // Los 5 medios iniciales más Postnet (migración 003); solo Efectivo y Postnet quedan activos.
  assert.equal(otra.prepare('SELECT COUNT(*) FROM medios_pago').pluck().get(), 6);
  assert.equal(otra.prepare('SELECT COUNT(*) FROM medios_pago WHERE activo = 1').pluck().get(), 2);
  otra.close();
  // Contexto sobre una base existente
  const ctx = crearContexto({ dataDir: dir, rutaBase: ruta });
  assert.equal(ctx.servicios.asistente.completado(), false);
  ctx.cerrar();
  ctx.cerrar();
});

test('respaldos: crear, rotar, diario, verificar y restaurar', () => {
  const ctx = nuevoContexto({ enArchivo: true });
  const s = ctx.servicios;
  crearProducto(ctx, { nombre: 'Asado', stock: 1000 });
  s.configuracion.guardar({ respaldos: { cantidad: 3 } });
  const r1 = s.respaldos.crearSincronico('manual');
  assert.match(r1.archivo, /^respaldo-20261007-100000-manual\.db$/);
  const r2 = s.respaldos.crearSincronico('manual');
  assert.notEqual(r2.archivo, r1.archivo, 'no pisa un respaldo del mismo segundo');
  assert.equal(s.respaldos.automaticoDiario(), null, 'ya hay respaldo de hoy');
  ctx.reloj.avanzar(24 * 3600 * 1000);
  assert.ok(s.respaldos.automaticoDiario().archivo.includes('diario'));
  for (let i = 0; i < 3; i++) {
    ctx.reloj.avanzar(1000);
    s.respaldos.crearSincronico('cierre de caja');
  }
  const lista = s.respaldos.listar();
  assert.equal(lista.length, 3, 'rotación: conserva los últimos N');
  assert.equal(lista[0].motivo, 'cierre de caja');
  assert.ok(lista[0].tamano > 0);

  const ruta = s.respaldos.rutaDe(lista[0].archivo);
  assert.deepEqual(Object.keys(s.respaldos.verificarArchivo(ruta)).sort(), ['ok', 'ventas', 'version']);
  assert.throws(() => s.respaldos.rutaDe('../carniceria.db'), /inválido/);
  assert.throws(() => s.respaldos.rutaDe('respaldo-20990101-000000.db'), /No se encontró/);

  // Cambios posteriores al respaldo
  const elegido = lista[0].archivo;
  crearProducto(ctx, { nombre: 'Vacío' });
  assert.equal(s.productos.listar().length, 2);
  assert.throws(
    () => s.respaldos.restaurar({ archivo: elegido }),
    (e) => e.codigo === 'PIN_REQUERIDO',
  );
  const res = s.respaldos.restaurar({ archivo: elegido }, { autorizado: true });
  assert.equal(res.ok, true);
  assert.equal(s.productos.listar().length, 1, 'volvió al estado del respaldo');
  assert.ok(
    s.respaldos.listar().some((r) => r.archivo === res.respaldo_previo),
    'hizo respaldo de seguridad',
  );
  assert.ok(s.auditoria.listar().some((a) => a.accion === 'respaldo_restaurado'));

  // Restaurar desde archivo subido
  const contenido = readFileSync(s.respaldos.rutaDe(res.respaldo_previo));
  s.respaldos.restaurar({ contenido }, { autorizado: true });
  assert.equal(s.productos.listar().length, 2);

  // Archivos inválidos
  assert.throws(
    () => s.respaldos.restaurar({ contenido: Buffer.from('no soy una base') }, { autorizado: true }),
    /no es una base de datos válida/,
  );
  const ajena = join(ctx.dataDir, 'ajena.db');
  const db = new Database(ajena);
  db.exec('CREATE TABLE cosa (x)');
  db.close();
  assert.equal(s.respaldos.verificarArchivo(ajena).ok, false);
  assert.throws(
    () => s.respaldos.restaurar({ contenido: readFileSync(ajena) }, { autorizado: true }),
    /no es un respaldo/,
  );
  // Versión más nueva
  const nueva = join(ctx.dataDir, 'nueva.db');
  ctx.db.prepare('VACUUM INTO ?').run(nueva);
  const dbn = new Database(nueva);
  dbn.prepare("INSERT INTO esquema_version (version, archivo) VALUES (999, 'futuro')").run();
  dbn.close();
  assert.match(s.respaldos.verificarArchivo(nueva).error, /más nueva/);
  // Base dañada
  const danada = join(ctx.dataDir, 'danada.db');
  const buf = readFileSync(nueva);
  buf.fill(7, 4096, 8192);
  writeFileSync(danada, buf);
  assert.equal(s.respaldos.verificarArchivo(danada).ok, false);
  assert.ok(ctx.db.open, 'la base sigue abierta después de errores');
  assert.equal(s.productos.listar().length, 2);
});

test('carpeta de respaldos configurable y carpeta inaccesible', () => {
  const ctx = nuevoContexto();
  const s = ctx.servicios;
  s.configuracion.guardar({ respaldos: { carpeta: 'otra-carpeta' } });
  assert.equal(s.respaldos.carpeta(), join(ctx.dataDir, 'otra-carpeta'));
  assert.deepEqual(s.respaldos.listar(), []);
  s.respaldos.crearSincronico('manual');
  assert.ok(existsSync(join(ctx.dataDir, 'otra-carpeta')));
  const archivo = join(ctx.dataDir, 'soy-un-archivo');
  writeFileSync(archivo, 'x');
  s.configuracion.guardar({ respaldos: { carpeta: join(archivo, 'sub') } });
  assert.throws(() => s.respaldos.crearSincronico('manual'), /pendrive/);
});
