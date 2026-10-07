import Database from 'better-sqlite3';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { abrirBase } from '../db/conexion.js';
import { migracionesDisponibles } from '../db/migrador.js';
import { ErrorNegocio, noEncontrado, pinRequerido } from '../lib/errores.js';

const PATRON = /^respaldo-\d{8}-\d{6}(-[a-z0-9-]+)?\.db$/;

/** Respaldos de la base con VACUUM INTO (copia consistente aunque el sistema esté en uso). */
export function crearServicioRespaldos(ctx) {
  function carpeta() {
    const conf = ctx.servicios.configuracion.obtener('respaldos');
    if (!conf.carpeta) return join(ctx.dataDir, 'respaldos');
    return isAbsolute(conf.carpeta) ? conf.carpeta : resolve(ctx.dataDir, conf.carpeta);
  }

  function asegurarCarpeta() {
    const dir = carpeta();
    try {
      mkdirSync(dir, { recursive: true });
      return dir;
    } catch {
      throw new ErrorNegocio(
        `No se puede usar la carpeta de respaldos "${dir}". Si es un pendrive, verificá que esté conectado.`,
      );
    }
  }

  function listar() {
    const dir = carpeta();
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .filter((f) => PATRON.test(f))
      .map((archivo) => {
        const st = statSync(join(dir, archivo));
        const m = archivo.match(/^respaldo-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-(.+))?\.db$/);
        return {
          archivo,
          fecha: `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`,
          motivo: (m[7] ?? '').replace(/-/g, ' '),
          tamano: st.size,
        };
      })
      .sort((a, b) => (a.archivo < b.archivo ? 1 : -1));
  }

  function rotar() {
    const cantidad = ctx.servicios.configuracion.obtener('respaldos').cantidad ?? 30;
    const lista = listar();
    for (const r of lista.slice(cantidad)) rmSync(join(carpeta(), r.archivo), { force: true });
  }

  /** Crea un respaldo y aplica la rotación. Devuelve sus datos. */
  function crearSincronico(motivo = 'manual') {
    const dir = asegurarCarpeta();
    const sello = ctx.ahora().replace(/[-:]/g, '').replace(' ', '-');
    const sufijo = String(motivo)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30);
    let archivo = `respaldo-${sello}${sufijo ? `-${sufijo}` : ''}.db`;
    for (let i = 2; existsSync(join(dir, archivo)); i++)
      archivo = `respaldo-${sello}-${sufijo || 'r'}-${i}.db`;
    const destino = join(dir, archivo);
    ctx.db.prepare('VACUUM INTO ?').run(destino);
    rotar();
    return { archivo, ruta: destino, tamano: statSync(destino).size };
  }

  /** Respaldo diario: si hoy no hay ninguno, crea uno. */
  function automaticoDiario() {
    const hoy = ctx.hoy().replace(/-/g, '');
    if (listar().some((r) => r.archivo.startsWith(`respaldo-${hoy}`))) return null;
    return crearSincronico('diario');
  }

  function rutaDe(archivo) {
    if (!PATRON.test(basename(String(archivo))) || basename(archivo) !== archivo)
      throw new ErrorNegocio('Nombre de respaldo inválido.');
    const ruta = join(carpeta(), archivo);
    if (!existsSync(ruta)) throw noEncontrado('el respaldo');
    return ruta;
  }

  /** Verifica que un archivo sea una base válida del sistema (integridad y versión). */
  function verificarArchivo(ruta) {
    let db;
    try {
      db = new Database(ruta, { readonly: true, fileMustExist: true });
      const integridad = db.pragma('integrity_check', { simple: true });
      if (integridad !== 'ok')
        return {
          ok: false,
          error: 'El archivo de respaldo está dañado (falló la verificación de integridad).',
        };
      const tablas = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all());
      for (const t of ['esquema_version', 'configuracion', 'ventas', 'productos']) {
        if (!tablas.has(t)) return { ok: false, error: 'El archivo no es un respaldo de este sistema.' };
      }
      const version = db.prepare('SELECT MAX(version) FROM esquema_version').pluck().get();
      const maxima = Math.max(...migracionesDisponibles().map((m) => m.version));
      if (version > maxima)
        return {
          ok: false,
          error: 'El respaldo es de una versión más nueva del sistema. Actualizá el sistema primero.',
        };
      return { ok: true, version, ventas: db.prepare('SELECT COUNT(*) FROM ventas').pluck().get() };
    } catch {
      return { ok: false, error: 'El archivo no es una base de datos válida.' };
    } finally {
      db?.close();
    }
  }

  /**
   * Restaura la base desde un respaldo (por nombre) o desde un archivo subido (buffer). Requiere PIN.
   * Antes de reemplazar, verifica la integridad y hace un respaldo de seguridad de la base actual.
   */
  function restaurar({ archivo, contenido }, { autorizado = false } = {}) {
    if (!autorizado) throw pinRequerido('Restaurar un respaldo necesita el PIN del dueño.');
    let origen;
    const temporal = join(ctx.dataDir, `restaurar-${Date.now()}.tmp.db`);
    if (contenido) {
      writeFileSync(temporal, contenido);
      origen = temporal;
    } else {
      origen = rutaDe(archivo);
    }
    try {
      const verificacion = verificarArchivo(origen);
      if (!verificacion.ok) throw new ErrorNegocio(verificacion.error);
      const seguridad = crearSincronico('antes de restaurar');
      ctx.db.close();
      for (const sufijo of ['-wal', '-shm']) rmSync(`${ctx.rutaBase}${sufijo}`, { force: true });
      copyFileSync(origen, ctx.rutaBase);
      ctx.db = abrirBase(ctx.rutaBase);
      ctx.servicios.auditoria.registrar('respaldo_restaurado', {
        detalle: { origen: archivo ?? 'archivo subido', seguridad: seguridad.archivo },
      });
      return { ok: true, respaldo_previo: seguridad.archivo, verificacion };
    } catch (e) {
      // Si la base quedó cerrada por un error, se vuelve a abrir.
      if (!ctx.db.open) ctx.db = abrirBase(ctx.rutaBase);
      throw e;
    } finally {
      rmSync(temporal, { force: true });
    }
  }

  return { carpeta, listar, crearSincronico, automaticoDiario, rutaDe, verificarArchivo, restaurar, rotar };
}
