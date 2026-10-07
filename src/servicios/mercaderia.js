import * as repo from '../repositorios/mercaderia.js';
import { ErrorNegocio, noEncontrado } from '../lib/errores.js';
import { formatearKg } from '../compartido/dinero.js';
import { esFechaValida, sumarDias } from '../lib/fechas.js';

/** Fecha y hora para una operación: si la fecha es hoy (o no se indica) usa la hora actual. */
export function fechaOperacion(ctx, fecha) {
  if (!fecha || fecha === ctx.hoy()) return ctx.ahora();
  if (!esFechaValida(fecha)) throw new ErrorNegocio('La fecha no es válida.');
  if (fecha > ctx.hoy()) throw new ErrorNegocio('La fecha no puede ser futura.');
  return `${fecha} 12:00:00`;
}

/**
 * Reparte el costo de una pieza entre sus cortes según el valor de venta de cada uno (método del valor relativo):
 * todos los cortes quedan con el mismo margen porcentual. Devuelve Map producto_id → costo por kg (centavos).
 * Si ningún corte tiene precio, reparte el costo por kilo en partes iguales.
 */
export function costosPorValorDeVenta(cortes, costoTotal, precioDe) {
  const resultado = new Map();
  if (!costoTotal) return resultado;
  const conKilos = cortes.filter((c) => c.cantidad > 0);
  const kilos = conKilos.reduce((s, c) => s + c.cantidad, 0);
  const valor = conKilos.reduce((s, c) => s + (precioDe(c.producto_id) * c.cantidad) / 1000, 0);
  for (const c of conKilos) {
    const costoKg = valor > 0 ? (costoTotal * precioDe(c.producto_id)) / valor : (costoTotal * 1000) / kilos;
    resultado.set(c.producto_id, Math.round(costoKg));
  }
  return resultado;
}

export function crearServicioMercaderia(ctx) {
  const db = () => ctx.db;

  // ------------------------------------------------------------ Plantillas de desposte

  function plantillaCompleta(p) {
    return { ...p, cortes: repo.cortes(db(), p.id) };
  }

  const listarPlantillas = ({ soloActivas = false } = {}) =>
    repo.listarPlantillas(db(), soloActivas).map(plantillaCompleta);

  function obtenerPlantilla(id) {
    const p = repo.obtenerPlantilla(db(), id);
    if (!p) throw noEncontrado('la plantilla de desposte');
    return plantillaCompleta(p);
  }

  function validarPlantilla({ nombre, merma, cortes }) {
    const limpio = String(nombre ?? '').trim();
    if (!limpio) throw new ErrorNegocio('Escribí el nombre de la plantilla.');
    if (!Number.isInteger(merma) || merma < 0 || merma >= 10000)
      throw new ErrorNegocio('La merma debe estar entre 0 y 99,99 %.');
    if (!Array.isArray(cortes) || cortes.length === 0)
      throw new ErrorNegocio('Agregá al menos un corte a la plantilla.');
    const ids = new Set();
    for (const c of cortes) {
      const producto = ctx.servicios.productos.obtener(c.producto_id);
      if (producto.unidad !== 'kg')
        throw new ErrorNegocio(`"${producto.nombre}" se vende por unidad: los cortes deben ser por kg.`);
      if (ids.has(c.producto_id))
        throw new ErrorNegocio(`"${producto.nombre}" está repetido en la plantilla.`);
      ids.add(c.producto_id);
      if (!Number.isInteger(c.porcentaje) || c.porcentaje <= 0)
        throw new ErrorNegocio(`El porcentaje de "${producto.nombre}" no es válido.`);
    }
    const suma = cortes.reduce((s, c) => s + c.porcentaje, 0) + merma;
    if (suma !== 10000) {
      throw new ErrorNegocio(
        `Los porcentajes de los cortes más la merma tienen que sumar 100 % (ahora suman ${(suma / 100).toFixed(2).replace('.', ',')} %).`,
      );
    }
    return limpio;
  }

  function guardarCortes(plantillaId, cortes) {
    repo.borrarCortes(db(), plantillaId);
    cortes.forEach((c, i) =>
      repo.insertarCorte(db(), {
        plantilla_id: plantillaId,
        producto_id: c.producto_id,
        porcentaje: c.porcentaje,
        orden: i,
      }),
    );
  }

  function crearPlantilla(datos) {
    const nombre = validarPlantilla(datos);
    if (repo.plantillaPorNombre(db(), nombre)) throw new ErrorNegocio(`Ya existe una plantilla "${nombre}".`);
    return db().transaction(() => {
      const id = Number(
        repo.insertarPlantilla(db(), { nombre, descripcion: datos.descripcion ?? null, merma: datos.merma }),
      );
      guardarCortes(id, datos.cortes);
      return obtenerPlantilla(id);
    })();
  }

  function actualizarPlantilla(id, datos) {
    const actual = obtenerPlantilla(id);
    const completo = {
      nombre: actual.nombre,
      merma: actual.merma,
      cortes: actual.cortes,
      descripcion: actual.descripcion,
      ...datos,
    };
    const nombre = validarPlantilla(completo);
    const otra = repo.plantillaPorNombre(db(), nombre);
    if (otra && otra.id !== id) throw new ErrorNegocio(`Ya existe una plantilla "${nombre}".`);
    return db().transaction(() => {
      repo.actualizarPlantilla(db(), id, {
        nombre,
        descripcion: completo.descripcion ?? null,
        merma: completo.merma,
        activo: completo.activo === undefined ? actual.activo : completo.activo ? 1 : 0,
      });
      guardarCortes(id, completo.cortes);
      return obtenerPlantilla(id);
    })();
  }

  /**
   * Reparte el peso total entre los cortes según la plantilla. El sobrante del redondeo va a la merma.
   * Si se indica costo_total, calcula el costo por kg de lo aprovechable (igual para todos los cortes).
   */
  function calcularDesposte({ plantilla_id, peso_total, costo_total = null }) {
    const plantilla = obtenerPlantilla(plantilla_id);
    if (!Number.isInteger(peso_total) || peso_total <= 0)
      throw new ErrorNegocio('Indicá el peso total de la pieza.');
    const cortes = plantilla.cortes.map((c) => ({
      producto_id: c.producto_id,
      producto: c.producto,
      porcentaje: c.porcentaje,
      cantidad: Math.floor((peso_total * c.porcentaje) / 10000),
    }));
    const aprovechable = cortes.reduce((s, c) => s + c.cantidad, 0);
    const merma = peso_total - aprovechable;
    const costoKg = costo_total && aprovechable > 0 ? Math.round((costo_total * 1000) / aprovechable) : null;
    const precios = new Map(plantilla.cortes.map((c) => [c.producto_id, c.precio]));
    const costos = costosPorValorDeVenta(cortes, costo_total, (id) => precios.get(id) ?? 0);
    return {
      plantilla: { id: plantilla.id, nombre: plantilla.nombre, merma: plantilla.merma },
      peso_total,
      cortes: cortes.map((c) => ({ ...c, costo_unitario: costos.get(c.producto_id) ?? null })),
      aprovechable,
      merma,
      costo_total,
      costo_kg: costoKg,
    };
  }

  /** Crea la compra asociada a un ingreso si se pidió (dentro de la transacción). */
  function registrarCompraAsociada(ingresoId, { proveedor_id, compra, total, fecha }) {
    if (!compra) return null;
    if (!proveedor_id) throw new ErrorNegocio('Para registrar la compra elegí el proveedor.');
    const importe = compra.total ?? total;
    if (!Number.isInteger(importe) || importe <= 0) throw new ErrorNegocio('Indicá el total de la compra.');
    return ctx.servicios.proveedores.crearCompra({
      proveedor_id,
      fecha: fecha.slice(0, 10),
      numero_comprobante: compra.numero_comprobante ?? null,
      total: importe,
      detalle: compra.detalle ?? null,
      ingreso_id: ingresoId,
    }).id;
  }

  function validarProveedor(id) {
    if (id == null) return null;
    ctx.servicios.proveedores.obtener(id);
    return id;
  }

  /**
   * Ingreso directo: items [{ producto_id, cantidad, costo_unitario? }], proveedor opcional, compra opcional.
   * costo_unitario es por kg (productos por kg) o por unidad.
   */
  function ingresoDirecto(datos) {
    const { items } = datos;
    if (!Array.isArray(items) || items.length === 0)
      throw new ErrorNegocio('Agregá al menos un producto al ingreso.');
    return db().transaction(() => {
      const fecha = fechaOperacion(ctx, datos.fecha);
      const proveedorId = validarProveedor(datos.proveedor_id);
      let costoTotal = 0;
      let costoCompleto = true;
      const preparados = items.map((it) => {
        const producto = ctx.servicios.productos.obtener(it.producto_id);
        if (!Number.isInteger(it.cantidad) || it.cantidad <= 0)
          throw new ErrorNegocio(`Indicá la cantidad de "${producto.nombre}".`);
        if (it.costo_unitario != null && (!Number.isInteger(it.costo_unitario) || it.costo_unitario < 0)) {
          throw new ErrorNegocio(`El costo de "${producto.nombre}" no es válido.`);
        }
        if (it.costo_unitario == null) costoCompleto = false;
        else
          costoTotal +=
            producto.unidad === 'kg'
              ? Math.round((it.costo_unitario * it.cantidad) / 1000)
              : it.costo_unitario * it.cantidad;
        return { producto, cantidad: it.cantidad, costo_unitario: it.costo_unitario ?? null };
      });
      const id = Number(
        repo.insertarIngreso(db(), {
          fecha,
          tipo: 'directo',
          proveedor_id: proveedorId,
          plantilla_id: null,
          descripcion:
            preparados.length === 1 ? preparados[0].producto.nombre : `${preparados.length} productos`,
          peso_total: null,
          merma: null,
          costo_total: costoCompleto ? costoTotal : null,
          notas: datos.notas ?? null,
        }),
      );
      for (const p of preparados) {
        repo.insertarIngresoItem(db(), {
          ingreso_id: id,
          producto_id: p.producto.id,
          cantidad: p.cantidad,
          costo_unitario: p.costo_unitario,
        });
        ctx.servicios.stock.aplicarMovimiento(p.producto.id, 'ingreso', p.cantidad, {
          motivo: 'Ingreso de mercadería',
          referencia_tipo: 'ingreso',
          referencia_id: id,
        });
        if (p.costo_unitario != null)
          ctx.servicios.productos.registrarCosto(p.producto.id, p.costo_unitario, 'Ingreso de mercadería');
      }
      registrarCompraAsociada(id, {
        proveedor_id: proveedorId,
        compra: datos.compra,
        total: costoCompleto ? costoTotal : null,
        fecha,
      });
      return obtenerIngreso(id);
    })();
  }

  /**
   * Ingreso por desposte. datos: { plantilla_id, peso_total, costo_total?, proveedor_id?, cortes: [{producto_id, cantidad}], notas?, compra? }
   * Los cortes pueden venir ajustados a mano; la merma es lo que no se asignó a ningún corte.
   */
  function ingresoDesposte(datos) {
    const plantilla = obtenerPlantilla(datos.plantilla_id);
    const { peso_total: pesoTotal } = datos;
    if (!Number.isInteger(pesoTotal) || pesoTotal <= 0)
      throw new ErrorNegocio('Indicá el peso total de la pieza.');
    const cortes =
      datos.cortes ?? calcularDesposte({ plantilla_id: plantilla.id, peso_total: pesoTotal }).cortes;
    if (!Array.isArray(cortes) || cortes.length === 0) throw new ErrorNegocio('No hay cortes para ingresar.');
    for (const c of cortes) {
      if (!Number.isInteger(c.cantidad) || c.cantidad < 0)
        throw new ErrorNegocio('Los kilos de cada corte no pueden ser negativos.');
    }
    const aprovechable = cortes.reduce((s, c) => s + c.cantidad, 0);
    if (aprovechable <= 0) throw new ErrorNegocio('Asigná kilos a al menos un corte.');
    if (aprovechable > pesoTotal) {
      throw new ErrorNegocio(
        `Los cortes suman ${formatearKg(aprovechable)}, más que el peso total (${formatearKg(pesoTotal)}).`,
      );
    }
    const costoTotal = datos.costo_total ?? null;
    if (costoTotal != null && (!Number.isInteger(costoTotal) || costoTotal < 0))
      throw new ErrorNegocio('El costo total no es válido.');
    const costos = costosPorValorDeVenta(
      cortes,
      costoTotal,
      (id) => ctx.servicios.productos.obtener(id).precio,
    );
    return db().transaction(() => {
      const fecha = fechaOperacion(ctx, datos.fecha);
      const proveedorId = validarProveedor(datos.proveedor_id);
      const id = Number(
        repo.insertarIngreso(db(), {
          fecha,
          tipo: 'desposte',
          proveedor_id: proveedorId,
          plantilla_id: plantilla.id,
          descripcion: `Desposte ${plantilla.nombre}`,
          peso_total: pesoTotal,
          merma: pesoTotal - aprovechable,
          costo_total: costoTotal,
          notas: datos.notas ?? null,
        }),
      );
      for (const c of cortes) {
        if (c.cantidad === 0) continue;
        const producto = ctx.servicios.productos.obtener(c.producto_id);
        if (producto.unidad !== 'kg')
          throw new ErrorNegocio(`"${producto.nombre}" no es un producto por kg.`);
        repo.insertarIngresoItem(db(), {
          ingreso_id: id,
          producto_id: producto.id,
          cantidad: c.cantidad,
          costo_unitario: costos.get(producto.id) ?? null,
        });
        ctx.servicios.stock.aplicarMovimiento(producto.id, 'ingreso', c.cantidad, {
          motivo: `Desposte ${plantilla.nombre}`,
          referencia_tipo: 'ingreso',
          referencia_id: id,
        });
        if (costos.has(producto.id)) {
          ctx.servicios.productos.registrarCosto(
            producto.id,
            costos.get(producto.id),
            `Desposte ${plantilla.nombre}`,
          );
        }
      }
      registrarCompraAsociada(id, {
        proveedor_id: proveedorId,
        compra: datos.compra,
        total: costoTotal,
        fecha,
      });
      return obtenerIngreso(id);
    })();
  }

  function obtenerIngreso(id) {
    const ingreso = repo.obtenerIngreso(db(), id);
    if (!ingreso) throw noEncontrado('el ingreso de mercadería');
    return { ...ingreso, items: repo.itemsIngreso(db(), id) };
  }

  function listarIngresos({ desde, hasta, limite = 200 } = {}) {
    const d = desde ?? sumarDias(ctx.hoy(), -60);
    const h = sumarDias(hasta ?? ctx.hoy(), 1);
    return repo.listarIngresos(db(), d, h, limite);
  }

  return {
    listarPlantillas,
    obtenerPlantilla,
    crearPlantilla,
    actualizarPlantilla,
    calcularDesposte,
    ingresoDirecto,
    ingresoDesposte,
    obtenerIngreso,
    listarIngresos,
  };
}
