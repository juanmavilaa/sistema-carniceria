import * as repo from '../repositorios/productos.js';
import { ErrorNegocio, noEncontrado, pinRequerido } from '../lib/errores.js';
import {
  formatearPesos,
  formatearPorcentaje,
  parsearKg,
  parsearPesos,
  redondearPrecio,
} from '../compartido/dinero.js';
import { normalizar } from '../lib/texto.js';
import { ALICUOTA_POR_DEFECTO, alicuotaValida } from '../facturacion/iva.js';

/** Un producto se vende con la alícuota de IVA que corresponda (ver Productos › IVA). */

const UNIDADES = {
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  unidad: 'unidad',
  unidades: 'unidad',
  u: 'unidad',
  un: 'unidad',
  'u.': 'unidad',
};

export function crearServicioProductos(ctx) {
  const db = () => ctx.db;

  /** Valida y normaliza los datos de un producto. `parcial` permite omitir campos (usa los actuales). */
  function normalizarDatos(datos, actual = null) {
    const d = { ...(actual ?? {}), ...datos };
    const nombre = String(d.nombre ?? '').trim();
    if (!nombre) throw new ErrorNegocio('Escribí el nombre del producto.');
    if (nombre.length > 80)
      throw new ErrorNegocio('El nombre del producto es demasiado largo (máximo 80 letras).');
    if (!['kg', 'unidad'].includes(d.unidad)) throw new ErrorNegocio('La unidad debe ser "kg" o "unidad".');
    if (!Number.isInteger(d.precio) || d.precio < 0 || d.precio > 1_000_000_000)
      throw new ErrorNegocio('El precio de venta no es válido (máximo $ 10.000.000).');
    if (d.costo != null && (!Number.isInteger(d.costo) || d.costo < 0 || d.costo > 1_000_000_000))
      throw new ErrorNegocio('El costo no es válido.');
    const codigo =
      d.codigo_barras == null || String(d.codigo_barras).trim() === ''
        ? null
        : String(d.codigo_barras).trim();
    if (codigo && !/^[0-9A-Za-z-]{3,32}$/.test(codigo)) {
      throw new ErrorNegocio('El código de barras solo puede tener números y letras (3 a 32).');
    }
    const plu = d.plu == null || d.plu === '' ? null : Number(d.plu);
    if (plu != null && (!Number.isInteger(plu) || plu < 1 || plu > 999999)) {
      throw new ErrorNegocio('El PLU debe ser un número entre 1 y 999999.');
    }
    const stockMinimo = d.stock_minimo ?? 0;
    if (!Number.isInteger(stockMinimo) || stockMinimo < 0)
      throw new ErrorNegocio('El stock mínimo no es válido.');
    const categoriaId = d.categoria_id ?? null;
    if (categoriaId != null) {
      const cat = ctx.servicios.categorias.obtener(categoriaId);
      if (!cat || cat.tipo !== 'producto') throw new ErrorNegocio('La categoría elegida no existe.');
    }
    const alicuota = d.alicuota_iva ?? ALICUOTA_POR_DEFECTO;
    if (!alicuotaValida(alicuota)) throw new ErrorNegocio('La alícuota de IVA elegida no es válida.');
    const normal = {
      nombre,
      codigo_barras: codigo,
      plu,
      categoria_id: categoriaId,
      unidad: d.unidad,
      precio: d.precio,
      costo: d.costo ?? null,
      stock_minimo: stockMinimo,
      activo: d.activo === undefined ? 1 : d.activo ? 1 : 0,
      alicuota_iva: alicuota,
      iva_confirmado: d.iva_confirmado === undefined ? 0 : d.iva_confirmado ? 1 : 0,
    };
    if (codigo) {
      const otro = repo.porCodigoBarras(db(), codigo);
      if (otro && otro.id !== actual?.id)
        throw new ErrorNegocio(`El código ${codigo} ya lo usa "${otro.nombre}".`);
    }
    if (plu != null) {
      const otro = repo.porPlu(db(), plu);
      if (otro && otro.id !== actual?.id) throw new ErrorNegocio(`El PLU ${plu} ya lo usa "${otro.nombre}".`);
    }
    return normal;
  }

  function obtener(id) {
    const p = repo.obtener(db(), id);
    if (!p) throw noEncontrado('el producto');
    return p;
  }

  const listar = (filtros) => repo.listar(db(), filtros);
  const buscar = (texto, limite) => (String(texto ?? '').trim() ? repo.buscar(db(), texto, limite) : []);
  const porCodigoBarras = (codigo) => repo.porCodigoBarras(db(), codigo);
  const porPlu = (plu) => repo.porPlu(db(), plu);

  function crear(datos) {
    const normal = normalizarDatos(datos);
    const stockInicial = datos.stock_inicial ?? 0;
    if (!Number.isInteger(stockInicial)) throw new ErrorNegocio('El stock inicial no es válido.');
    return db().transaction(() => {
      const fecha = ctx.ahora();
      const id = Number(repo.insertar(db(), { ...normal, fecha }));
      repo.insertarHistorialPrecio(db(), {
        producto_id: id,
        fecha,
        precio_nuevo: normal.precio,
        costo_nuevo: normal.costo,
        motivo: 'Alta del producto',
      });
      if (stockInicial !== 0) {
        ctx.servicios.stock.aplicarMovimiento(id, stockInicial > 0 ? 'ingreso' : 'ajuste', stockInicial, {
          motivo: 'Stock inicial',
        });
      }
      return repo.obtener(db(), id);
    })();
  }

  /** Actualiza un producto. Cambiar el precio de venta requiere autorización del dueño. */
  function actualizar(id, datos, { autorizado = false, motivo = 'Edición del producto' } = {}) {
    return db().transaction(() => {
      const actual = obtener(id);
      const normal = normalizarDatos(datos, actual);
      const cambiaPrecio = normal.precio !== actual.precio;
      if (cambiaPrecio && !autorizado) throw pinRequerido('Cambiar el precio necesita el PIN del dueño.');
      if (normal.unidad !== actual.unidad && actual.stock_actual !== 0) {
        throw new ErrorNegocio(
          'No se puede cambiar la unidad de un producto con stock. Primero ajustá el stock a cero.',
        );
      }
      const fecha = ctx.ahora();
      repo.actualizar(db(), id, { ...normal, fecha });
      if (cambiaPrecio || normal.costo !== actual.costo) {
        repo.insertarHistorialPrecio(db(), {
          producto_id: id,
          fecha,
          precio_anterior: actual.precio,
          precio_nuevo: normal.precio,
          costo_anterior: actual.costo,
          costo_nuevo: normal.costo,
          motivo,
        });
      }
      if (cambiaPrecio) {
        ctx.servicios.auditoria.registrar('precio_cambiado', {
          entidad: 'producto',
          entidad_id: id,
          detalle: {
            producto: normal.nombre,
            antes: formatearPesos(actual.precio),
            despues: formatearPesos(normal.precio),
          },
        });
      }
      return repo.obtener(db(), id);
    })();
  }

  /** Actualiza el costo (por ejemplo al ingresar mercadería). Dentro de la transacción del llamador. */
  function registrarCosto(id, costo, motivo) {
    const actual = obtener(id);
    if (costo == null || costo === actual.costo) return;
    const fecha = ctx.ahora();
    repo.actualizarCosto(db(), id, costo, fecha);
    repo.insertarHistorialPrecio(db(), {
      producto_id: id,
      fecha,
      precio_anterior: actual.precio,
      precio_nuevo: actual.precio,
      costo_anterior: actual.costo,
      costo_nuevo: costo,
      motivo,
    });
  }

  const historialPrecios = (id) => {
    obtener(id);
    return repo.historialPrecios(db(), id);
  };

  // ---------------------------------------------------------------- Importación

  const leerCampo = (fila, ...nombres) => {
    for (const [k, v] of Object.entries(fila)) {
      const clave = normalizar(k).replace(/[^a-z0-9]/g, '');
      if (nombres.includes(clave) && v !== null && v !== undefined && String(v).trim() !== '') return v;
    }
    return undefined;
  };

  /** Convierte una fila de planilla a datos de producto. Devuelve { datos, errores }. */
  function interpretarFila(fila) {
    const errores = [];
    const nombre = leerCampo(fila, 'nombre', 'producto', 'descripcion');
    const unidadTexto = normalizar(leerCampo(fila, 'unidad') ?? 'kg');
    const unidad = UNIDADES[unidadTexto];
    if (!nombre) errores.push('Falta el nombre.');
    if (!unidad) errores.push(`La unidad "${unidadTexto}" no es válida (usá kg o unidad).`);
    const precioCrudo = leerCampo(fila, 'precio', 'preciodeventa', 'precioventa');
    const precio =
      precioCrudo === undefined
        ? null
        : parsearPesos(typeof precioCrudo === 'number' ? precioCrudo : String(precioCrudo));
    if (precio == null || precio < 0) errores.push('El precio no es válido.');
    const costoCrudo = leerCampo(fila, 'costo');
    const costo =
      costoCrudo === undefined
        ? null
        : parsearPesos(typeof costoCrudo === 'number' ? costoCrudo : String(costoCrudo));
    if (costoCrudo !== undefined && (costo == null || costo < 0)) errores.push('El costo no es válido.');
    const cantidad = (crudo, etiqueta) => {
      if (crudo === undefined) return undefined;
      const v =
        unidad === 'kg'
          ? parsearKg(typeof crudo === 'number' ? crudo : String(crudo))
          : Number(String(crudo).replace(',', '.'));
      if (v == null || !Number.isFinite(v) || (unidad !== 'kg' && !Number.isInteger(v))) {
        errores.push(`${etiqueta} no es válido.`);
        return undefined;
      }
      return v;
    };
    const stockMinimo = cantidad(leerCampo(fila, 'stockminimo', 'minimo'), 'El stock mínimo');
    const stock = cantidad(leerCampo(fila, 'stock', 'stockactual'), 'El stock');
    const pluCrudo = leerCampo(fila, 'plu');
    const activoCrudo = leerCampo(fila, 'activo');
    const activo =
      activoCrudo === undefined ? true : !['no', '0', 'false', 'inactivo'].includes(normalizar(activoCrudo));
    return {
      errores,
      datos: {
        nombre: nombre == null ? '' : String(nombre).trim(),
        codigo_barras: leerCampo(fila, 'codigobarras', 'codigo', 'ean', 'codigodebarras'),
        plu: pluCrudo === undefined ? null : Number(pluCrudo),
        categoria: leerCampo(fila, 'categoria', 'rubro'),
        unidad,
        precio,
        costo,
        stock_minimo: stockMinimo,
        stock,
        activo,
      },
    };
  }

  /**
   * Importa filas (objetos con encabezados de columna). Primero valida todo; si `aplicar` es true
   * guarda las filas válidas. Si cambia algún precio existente requiere autorización.
   */
  function importar(filas, { aplicar = false, autorizado = false } = {}) {
    if (!Array.isArray(filas) || filas.length === 0) throw new ErrorNegocio('La planilla está vacía.');
    if (filas.length > 10000) throw new ErrorNegocio('La planilla tiene demasiadas filas (máximo 10.000).');
    const resultado = { total: filas.length, nuevos: 0, actualizados: 0, errores: [], cambian_precio: 0 };
    const vistos = new Set();
    const validas = [];
    filas.forEach((fila, i) => {
      const numero = i + 2; // fila 1 = encabezados
      const { datos, errores } = interpretarFila(fila ?? {});
      const clave = datos.codigo_barras ? `c:${datos.codigo_barras}` : `n:${normalizar(datos.nombre)}`;
      if (vistos.has(clave)) errores.push('Producto repetido en la planilla.');
      vistos.add(clave);
      let existente = null;
      if (!errores.length) {
        existente =
          (datos.codigo_barras && repo.porCodigoBarras(db(), String(datos.codigo_barras))) ||
          repo.porNombre(db(), datos.nombre);
        try {
          const cat = datos.categoria
            ? ctx.servicios.categorias
                .listar('producto')
                .find((c) => normalizar(c.nombre) === normalizar(datos.categoria))
            : null;
          normalizarDatos({ ...datos, categoria_id: cat?.id ?? null }, existente);
        } catch (e) {
          if (!(e instanceof ErrorNegocio)) throw e;
          errores.push(e.message);
        }
      }
      if (errores.length) {
        resultado.errores.push({ fila: numero, nombre: datos.nombre || '(sin nombre)', mensajes: errores });
        return;
      }
      if (existente) {
        resultado.actualizados += 1;
        if (existente.precio !== datos.precio) resultado.cambian_precio += 1;
      } else resultado.nuevos += 1;
      validas.push({ datos, existente });
    });
    if (!aplicar) return resultado;
    if (resultado.cambian_precio > 0 && !autorizado) {
      throw pinRequerido('La importación cambia precios: necesita el PIN del dueño.');
    }
    db().transaction(() => {
      for (const { datos, existente } of validas) {
        const categoria_id = datos.categoria
          ? ctx.servicios.categorias.obtenerOCrear('producto', datos.categoria).id
          : null;
        const base = {
          nombre: datos.nombre,
          codigo_barras: datos.codigo_barras ?? null,
          plu: datos.plu,
          categoria_id: categoria_id ?? existente?.categoria_id ?? null,
          unidad: datos.unidad,
          precio: datos.precio,
          costo: datos.costo ?? existente?.costo ?? null,
          stock_minimo: datos.stock_minimo ?? existente?.stock_minimo ?? 0,
          activo: datos.activo,
        };
        if (existente) {
          actualizar(existente.id, base, { autorizado: true, motivo: 'Importación de planilla' });
          if (datos.stock !== undefined && datos.stock !== existente.stock_actual) {
            ctx.servicios.stock.aplicarMovimiento(
              existente.id,
              'ajuste',
              datos.stock - existente.stock_actual,
              {
                motivo: 'Importación de planilla',
              },
            );
          }
        } else {
          crear({ ...base, stock_inicial: datos.stock ?? 0 });
        }
      }
      ctx.servicios.auditoria.registrar('productos_importados', {
        detalle: {
          nuevos: resultado.nuevos,
          actualizados: resultado.actualizados,
          con_errores: resultado.errores.length,
        },
      });
    })();
    return { ...resultado, aplicado: true };
  }

  // ---------------------------------------------------- Actualización masiva de precios

  function seleccionar({ categoria_id, producto_ids }) {
    if (Array.isArray(producto_ids) && producto_ids.length) {
      return producto_ids.map((id) => obtener(id));
    }
    if (categoria_id) return repo.listar(db(), { categoria_id, activo: true });
    return repo.listar(db(), { activo: true });
  }

  /**
   * Calcula los precios nuevos sin guardar.
   * params: { modo: 'porcentaje'|'monto', valor (puntos básicos o centavos, puede ser negativo),
   *           categoria_id?, producto_ids?, redondear?: boolean }
   */
  function previsualizarPrecios(params) {
    const { modo, valor } = params;
    if (!['porcentaje', 'monto'].includes(modo))
      throw new ErrorNegocio('Elegí si el aumento es por porcentaje o por monto.');
    if (!Number.isInteger(valor) || valor === 0) throw new ErrorNegocio('Indicá el valor del aumento.');
    if (modo === 'porcentaje' && valor <= -10000)
      throw new ErrorNegocio('El porcentaje no puede bajar el precio a cero o menos.');
    const regla =
      params.redondear === false
        ? { modo: 'ninguno', multiplo: 1 }
        : ctx.servicios.configuracion.obtener('redondeo');
    const productos = seleccionar(params);
    if (!productos.length) throw new ErrorNegocio('No hay productos para actualizar con ese criterio.');
    const filas = productos.map((p) => {
      const bruto =
        modo === 'porcentaje' ? Math.round((p.precio * (10000 + valor)) / 10000) : p.precio + valor;
      const nuevo = Math.max(0, redondearPrecio(Math.max(0, bruto), regla));
      return {
        id: p.id,
        nombre: p.nombre,
        unidad: p.unidad,
        categoria: p.categoria,
        precio_actual: p.precio,
        precio_nuevo: nuevo,
      };
    });
    return { filas, cambian: filas.filter((f) => f.precio_nuevo !== f.precio_actual).length, regla };
  }

  function aplicarPrecios(params, { autorizado = false } = {}) {
    if (!autorizado) throw pinRequerido('Actualizar precios necesita el PIN del dueño.');
    const vista = previsualizarPrecios(params);
    const cambios = vista.filas.filter((f) => f.precio_nuevo !== f.precio_actual);
    if (!cambios.length) throw new ErrorNegocio('Ningún precio cambia con ese criterio.');
    const descripcion =
      params.modo === 'porcentaje'
        ? `Aumento de ${formatearPorcentaje(params.valor)}`
        : `Aumento de ${formatearPesos(params.valor)}`;
    return db().transaction(() => {
      const fecha = ctx.ahora();
      const loteId = Number(
        repo.insertarLote(db(), { fecha, descripcion, cantidad_productos: cambios.length }),
      );
      for (const c of cambios) {
        repo.actualizarPrecio(db(), c.id, c.precio_nuevo, fecha);
        repo.insertarHistorialPrecio(db(), {
          producto_id: c.id,
          fecha,
          precio_anterior: c.precio_actual,
          precio_nuevo: c.precio_nuevo,
          motivo: descripcion,
          lote_id: loteId,
        });
      }
      ctx.servicios.auditoria.registrar('precios_masivos', {
        entidad: 'lote_precios',
        entidad_id: loteId,
        detalle: { descripcion, productos: cambios.length },
      });
      return { lote_id: loteId, actualizados: cambios.length, descripcion };
    })();
  }

  /** Fija y confirma la alícuota de IVA de todos los productos de una categoría (o sin categoría). Queda auditado. */
  function confirmarIvaCategoria(categoriaId, alicuota) {
    if (!alicuotaValida(alicuota)) throw new ErrorNegocio('La alícuota de IVA elegida no es válida.');
    const cambios = repo.confirmarIvaPorCategoria(db(), categoriaId, alicuota, ctx.ahora());
    ctx.servicios.auditoria.registrar('iva_productos_confirmado', {
      detalle: { categoria_id: categoriaId, alicuota_iva: alicuota, productos: cambios },
    });
    return { productos: cambios, resumen: repo.resumenIva(db()) };
  }

  return {
    obtener,
    listar,
    buscar,
    porCodigoBarras,
    porPlu,
    crear,
    actualizar,
    registrarCosto,
    historialPrecios,
    resumenIva: () => repo.resumenIva(db()),
    confirmarIvaCategoria,
    importar,
    previsualizarPrecios,
    aplicarPrecios,
    lotesPrecios: () => repo.listarLotes(db()),
  };
}
