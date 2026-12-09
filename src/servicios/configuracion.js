import * as repo from '../repositorios/configuracion.js';
import { ErrorNegocio } from '../lib/errores.js';
import { obtenerPreset } from '../balanza/presets.js';
import { validarFormato } from '../balanza/parser.js';

/** Valores por defecto de toda la configuración editable desde la interfaz. */
export function configuracionPorDefecto() {
  return {
    comercio: { nombre: 'Mi Carnicería', cuit: '', direccion: '', telefono: '', logo: null },
    ticket: {
      ancho: 80,
      encabezado: '',
      pie: '¡Gracias por su compra!',
      mostrar_logo: true,
      imprimir_automatico: false,
    },
    apariencia: { color_acento: '#b4232a', tema: 'sistema' },
    semana_inicio: 1,
    redondeo: { modo: 'cercano', multiplo: 1000 },
    descuentos: { limite_porcentaje: 1000, limite_monto: 500000 },
    respaldos: { carpeta: '', cantidad: 30 },
    balanza: {
      habilitada: true,
      preset: 'generico_peso_plu5',
      formato: structuredClone(obtenerPreset('generico_peso_plu5').formato),
    },
    facturacion: {
      modo: 'deshabilitado',
      condicion_fiscal: 'monotributo',
      cuit: '',
      razon_social: '',
      domicilio: '',
      ingresos_brutos: '',
      inicio_actividades: '',
      punto_venta: null,
      // Punto de venta de Responsable Inscripto (el de Monotributo es "punto_venta"). Se usa al activar el modo RI.
      punto_venta_ri: null,
      ri_desde: '',
      ri_activado_en: null,
      ri_activado_por: null,
      ambiente: 'homologacion',
      facturar_todas: false,
      // Monto (en centavos) desde el cual una Factura B a consumidor final exige identificar al receptor.
      // VERIFICAR VALOR VIGENTE con el contador: cambia por normativa. null = no configurado.
      umbral_identificacion_b: null,
      alicuota_iva: 2100,
    },
    asistente_completado: false,
  };
}

/** Claves que nunca se envían al navegador. */
const CLAVES_PRIVADAS = new Set(['pin_hash']);

const esTexto = (v, max = 200) => typeof v === 'string' && v.length <= max;
const esBool = (v) => typeof v === 'boolean';
const esEntero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/** Validadores por clave: devuelven el valor normalizado o lanzan ErrorNegocio. */
const validadores = {
  comercio(v) {
    if (!esTexto(v.nombre, 80) || !v.nombre.trim()) throw new ErrorNegocio('Escribí el nombre del comercio.');
    for (const c of ['cuit', 'direccion', 'telefono']) {
      if (v[c] != null && !esTexto(v[c], 120)) throw new ErrorNegocio(`El dato "${c}" es demasiado largo.`);
    }
    if (v.logo != null) {
      if (!esTexto(v.logo, 400_000) || !/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(v.logo)) {
        throw new ErrorNegocio('El logo debe ser una imagen PNG, JPG, WEBP o SVG de menos de 300 KB.');
      }
    }
    return {
      nombre: v.nombre.trim(),
      cuit: (v.cuit ?? '').trim(),
      direccion: (v.direccion ?? '').trim(),
      telefono: (v.telefono ?? '').trim(),
      logo: v.logo ?? null,
    };
  },
  ticket(v) {
    if (![58, 80].includes(v.ancho)) throw new ErrorNegocio('El ancho del ticket debe ser 58 u 80 mm.');
    if (!esTexto(v.encabezado ?? '', 300) || !esTexto(v.pie ?? '', 300)) {
      throw new ErrorNegocio('El encabezado y el pie del ticket pueden tener hasta 300 letras.');
    }
    return {
      ancho: v.ancho,
      encabezado: v.encabezado ?? '',
      pie: v.pie ?? '',
      mostrar_logo: v.mostrar_logo !== false,
      imprimir_automatico: Boolean(v.imprimir_automatico),
    };
  },
  apariencia(v) {
    if (!/^#[0-9a-fA-F]{6}$/.test(v.color_acento ?? ''))
      throw new ErrorNegocio('Elegí un color de acento válido.');
    if (!['sistema', 'claro', 'oscuro'].includes(v.tema))
      throw new ErrorNegocio('El tema debe ser claro, oscuro o sistema.');
    return { color_acento: v.color_acento.toLowerCase(), tema: v.tema };
  },
  semana_inicio(v) {
    if (!esEntero(v, 0, 6)) throw new ErrorNegocio('El día de inicio de la semana no es válido.');
    return v;
  },
  redondeo(v) {
    if (!['ninguno', 'arriba', 'abajo', 'cercano'].includes(v.modo))
      throw new ErrorNegocio('El tipo de redondeo no es válido.');
    if (!esEntero(v.multiplo, 1, 10_000_000)) throw new ErrorNegocio('El múltiplo de redondeo no es válido.');
    return { modo: v.modo, multiplo: v.multiplo };
  },
  descuentos(v) {
    if (!esEntero(v.limite_porcentaje, 0, 10000))
      throw new ErrorNegocio('El límite de descuento en % debe estar entre 0 y 100.');
    if (!esEntero(v.limite_monto, 0, 1_000_000_000))
      throw new ErrorNegocio('El límite de descuento en pesos no es válido.');
    return { limite_porcentaje: v.limite_porcentaje, limite_monto: v.limite_monto };
  },
  respaldos(v) {
    if (!esTexto(v.carpeta ?? '', 500)) throw new ErrorNegocio('La carpeta de respaldos no es válida.');
    if (!esEntero(v.cantidad ?? 30, 1, 365))
      throw new ErrorNegocio('La cantidad de respaldos debe estar entre 1 y 365.');
    return { carpeta: (v.carpeta ?? '').trim(), cantidad: v.cantidad ?? 30 };
  },
  balanza(v) {
    if (!esBool(v.habilitada)) throw new ErrorNegocio('Indicá si la balanza está habilitada.');
    if (v.preset != null && !obtenerPreset(v.preset) && v.preset !== 'personalizado') {
      throw new ErrorNegocio('El formato de balanza elegido no existe.');
    }
    if (v.habilitada) {
      const errores = validarFormato(v.formato);
      if (errores.length)
        throw new ErrorNegocio(`El formato de etiqueta tiene problemas: ${errores.join(' ')}`);
    }
    return { habilitada: v.habilitada, preset: v.preset ?? 'personalizado', formato: v.formato ?? null };
  },
  facturacion(v) {
    if (!['deshabilitado', 'simulado', 'arca'].includes(v.modo))
      throw new ErrorNegocio('El modo de facturación no es válido.');
    if (!['monotributo', 'responsable_inscripto'].includes(v.condicion_fiscal)) {
      throw new ErrorNegocio('La condición fiscal debe ser Monotributo o Responsable Inscripto.');
    }
    if (v.cuit && !/^\d{11}$/.test(String(v.cuit).replace(/-/g, ''))) {
      throw new ErrorNegocio('El CUIT debe tener 11 números.');
    }
    if (v.punto_venta != null && !esEntero(v.punto_venta, 1, 99999))
      throw new ErrorNegocio('El punto de venta no es válido.');
    if (v.punto_venta_ri != null && !esEntero(v.punto_venta_ri, 1, 99999))
      throw new ErrorNegocio('El punto de venta de Responsable Inscripto no es válido.');
    if (!['homologacion', 'produccion'].includes(v.ambiente))
      throw new ErrorNegocio('El ambiente debe ser homologación o producción.');
    if (v.umbral_identificacion_b != null && !esEntero(v.umbral_identificacion_b, 0, 1e13)) {
      throw new ErrorNegocio('El monto de identificación obligatoria no es válido.');
    }
    if (!esEntero(v.alicuota_iva ?? 2100, 0, 10000))
      throw new ErrorNegocio('La alícuota de IVA no es válida.');
    return {
      modo: v.modo,
      condicion_fiscal: v.condicion_fiscal,
      cuit: String(v.cuit ?? '').replace(/-/g, ''),
      razon_social: String(v.razon_social ?? '').slice(0, 120),
      domicilio: String(v.domicilio ?? '').slice(0, 200),
      ingresos_brutos: String(v.ingresos_brutos ?? '').slice(0, 40),
      inicio_actividades: String(v.inicio_actividades ?? '').slice(0, 10),
      punto_venta: v.punto_venta ?? null,
      punto_venta_ri: v.punto_venta_ri ?? null,
      ri_desde: String(v.ri_desde ?? '').slice(0, 10),
      ri_activado_en: v.ri_activado_en ? String(v.ri_activado_en).slice(0, 30) : null,
      ri_activado_por: v.ri_activado_por ? String(v.ri_activado_por).slice(0, 80) : null,
      ambiente: v.ambiente,
      facturar_todas: Boolean(v.facturar_todas),
      umbral_identificacion_b: v.umbral_identificacion_b ?? null,
      alicuota_iva: v.alicuota_iva ?? 2100,
    };
  },
  asistente_completado(v) {
    if (!esBool(v)) throw new ErrorNegocio('Valor inválido.');
    return v;
  },
};

export function crearServicioConfiguracion(ctx) {
  const defecto = configuracionPorDefecto();

  function obtener(clave) {
    const guardado = repo.leer(ctx.db, clave);
    if (guardado === undefined) return structuredClone(defecto[clave]);
    const valor = JSON.parse(guardado);
    // Mezcla superficial con los defaults para que claves nuevas tengan valor.
    if (defecto[clave] && typeof defecto[clave] === 'object' && !Array.isArray(defecto[clave]) && valor) {
      return { ...structuredClone(defecto[clave]), ...valor };
    }
    return valor;
  }

  /** Toda la configuración pública (sin secretos). */
  function obtenerTodo() {
    const resultado = {};
    for (const clave of Object.keys(defecto)) resultado[clave] = obtener(clave);
    return resultado;
  }

  /** Guarda varias claves validándolas. Devuelve la configuración completa resultante. */
  function guardar(cambios) {
    const normalizados = {};
    for (const [clave, valor] of Object.entries(cambios ?? {})) {
      if (CLAVES_PRIVADAS.has(clave) || !validadores[clave]) {
        throw new ErrorNegocio(`No se puede modificar la configuración "${clave}".`);
      }
      const actual = obtener(clave);
      const combinado =
        valor && typeof valor === 'object' && !Array.isArray(valor) ? { ...actual, ...valor } : valor;
      normalizados[clave] = validadores[clave](combinado);
    }
    ctx.db.transaction(() => {
      for (const [clave, valor] of Object.entries(normalizados))
        repo.escribir(ctx.db, clave, JSON.stringify(valor));
    })();
    return obtenerTodo();
  }

  /** Lectura/escritura de valores internos (no validados, no expuestos). */
  const interno = {
    leer: (clave) => {
      const v = repo.leer(ctx.db, clave);
      return v === undefined ? undefined : JSON.parse(v);
    },
    escribir: (clave, valor) => repo.escribir(ctx.db, clave, JSON.stringify(valor)),
  };

  return { obtener, obtenerTodo, guardar, interno, porDefecto: () => configuracionPorDefecto() };
}
