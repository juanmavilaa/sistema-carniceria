// Tablas de parámetros de ARCA (FEParamGet*): se consultan al servicio y se guardan en disco por un tiempo, para no
// pedirlas en cada comprobante y para poder seguir emitiendo si ARCA no las responde un momento.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ErrorArca } from './wsaa.js';

const UN_DIA_MS = 24 * 60 * 60 * 1000;

/** Clase (letra) de cada tipo de comprobante de ARCA (FEParamGetTiposCbte). */
const CLASE_POR_TIPO = { 1: 'A', 2: 'A', 3: 'A', 6: 'B', 7: 'B', 8: 'B', 11: 'C', 12: 'C', 13: 'C' };
export const claseDeTipo = (tipo) => CLASE_POR_TIPO[tipo] ?? null;

const sinAcentos = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/**
 * Cómo se reconoce cada condición del receptor dentro de la tabla de ARCA. El número (Id) nunca está en el código:
 * sale de lo que informa FEParamGetCondicionIvaReceptor para la clase del comprobante.
 */
const REGLAS_CONDICION = {
  consumidor_final: (d) => /consumidor final/.test(d),
  responsable_inscripto: (d) => /responsable inscripto/.test(d) && !/percepc|agente/.test(d),
  monotributo: (d) => /responsable monotributo/.test(d),
  exento: (d) => /exento/.test(d),
  no_alcanzado: (d) => /no alcanzado/.test(d),
};
export const CONDICIONES_RECEPTOR = Object.keys(REGLAS_CONDICION);

/** Id de la condición dentro de la tabla de la clase, o null si ARCA no la admite para esa clase. */
export function elegirCondicion(tabla, clave) {
  const regla = REGLAS_CONDICION[clave];
  if (!regla) return null;
  return tabla.find((c) => regla(sinAcentos(c.descripcion)))?.id ?? null;
}

export class ParametrosArca {
  /** @param {{ cliente: object, rutaCache: string, ttlMs?: number, ahora?: () => number }} o */
  constructor({ cliente, rutaCache, ttlMs = UN_DIA_MS, ahora = () => Date.now() }) {
    this.cliente = cliente;
    this.rutaCache = rutaCache;
    this.ttlMs = ttlMs;
    this.ahora = ahora;
    this.memoria = this.#leer();
  }

  #leer() {
    try {
      return existsSync(this.rutaCache) ? JSON.parse(readFileSync(this.rutaCache, 'utf8')) : {};
    } catch {
      return {};
    }
  }

  #guardar() {
    try {
      mkdirSync(dirname(this.rutaCache), { recursive: true });
      writeFileSync(this.rutaCache, JSON.stringify(this.memoria));
    } catch {
      /* el caché es una ayuda: si no se puede escribir, se sigue con el de memoria */
    }
  }

  /** Devuelve la tabla vigente; si ARCA no responde usa la última guardada. */
  async #tabla(clave, traer) {
    const guardada = this.memoria[clave];
    if (guardada && this.ahora() - guardada.al < this.ttlMs) return guardada.items;
    try {
      const items = await traer();
      if (items.length) {
        this.memoria[clave] = { al: this.ahora(), items };
        this.#guardar();
        return items;
      }
    } catch (e) {
      if (!guardada) throw e;
    }
    if (guardada) return guardada.items;
    throw new ErrorArca('ARCA no informó la tabla de parámetros pedida. Probá de nuevo en unos minutos.', {
      red: true,
    });
  }

  condicionesReceptor(clase) {
    return this.#tabla(`condiciones_${clase}`, () => this.cliente.condicionesIvaReceptor(clase));
  }

  tiposIva() {
    return this.#tabla('tipos_iva', () => this.cliente.tiposIva());
  }

  /** Id que ARCA asigna a la condición del receptor (`clave`) para comprobantes de esa clase (A, B o C). */
  async condicionId(clave, clase) {
    const id = elegirCondicion(await this.condicionesReceptor(clase), clave);
    if (id == null)
      throw new ErrorArca(
        `ARCA no admite la condición "${clave}" del receptor en comprobantes clase ${clase}.`,
      );
    return id;
  }
}
