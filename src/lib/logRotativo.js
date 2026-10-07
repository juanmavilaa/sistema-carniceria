import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { aFechaLocal } from './fechas.js';

/** Stream de log que escribe un archivo por día en la carpeta indicada y conserva los últimos `dias`. */
export class LogRotativo extends Writable {
  constructor(carpeta, { dias = 14, espejo = null } = {}) {
    super();
    this.carpeta = carpeta;
    this.dias = dias;
    this.espejo = espejo;
    this.diaActual = null;
    mkdirSync(carpeta, { recursive: true });
  }

  archivo() {
    const hoy = aFechaLocal(new Date());
    if (hoy !== this.diaActual) {
      this.diaActual = hoy;
      this.limpiar();
    }
    return join(this.carpeta, `servidor-${hoy}.log`);
  }

  limpiar() {
    const archivos = readdirSync(this.carpeta)
      .filter((f) => /^servidor-\d{4}-\d{2}-\d{2}\.log$/.test(f))
      .sort()
      .reverse();
    for (const f of archivos.slice(this.dias)) rmSync(join(this.carpeta, f), { force: true });
  }

  _write(chunk, _encoding, callback) {
    try {
      appendFileSync(this.archivo(), chunk);
      this.espejo?.write(chunk);
      callback();
    } catch (e) {
      callback(e);
    }
  }
}
