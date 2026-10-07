// Productos: alta y edición, importación/exportación de planillas y actualización masiva de precios.
import { get, post, put } from '../api.js';
import { estado, recargarEstado } from '../estado.js';
import { exportarExcel, leerPlanilla } from '../exportar.js';
import {
  $,
  $$,
  abrirModal,
  botonAyuda,
  cantidad,
  crudo,
  error,
  estadoVacio,
  exito,
  fechaHora,
  formatearPorcentaje,
  html,
  icono,
  kgEditable,
  mostrarError,
  parsearKg,
  parsearPesos,
  parsearPorcentaje,
  pesos,
  pesosEditable,
  pintar,
} from '../ui.js';

export async function montar(contenedor) {
  let productos = [];
  let filtros = { texto: '', categoria_id: '', inactivos: false };
  const seleccion = new Set();

  async function cargar() {
    productos = await get('/productos');
  }

  const visibles = () => {
    const t = filtros.texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return productos.filter(
      (p) =>
        (filtros.inactivos || p.activo) &&
        (!filtros.categoria_id || String(p.categoria_id) === filtros.categoria_id) &&
        (!t ||
          p.nombre_busqueda.includes(t) ||
          p.codigo_barras === filtros.texto ||
          String(p.plu) === filtros.texto),
    );
  };

  function render() {
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('package')} Productos</h1>
          <div class="acciones">
            <button class="btn btn-primario" id="nuevo">${icono('plus')} Nuevo producto</button>
            <button class="btn" id="precios">${icono('percent')} Actualizar precios</button>
            <button class="btn" id="importar">${icono('upload')} Importar</button>
            <button class="btn" id="exportar">${icono('file-spreadsheet')} Exportar</button>
            ${botonAyuda('Acá cargás tus productos con su precio por kg o por unidad. "Actualizar precios" sube (o baja) varios precios de una vez, por porcentaje o monto, con vista previa. Podés importar tu lista desde Excel: descargá la planilla modelo para ver las columnas.')}
          </div>
        </div>
        <div class="barra-herramientas">
          <div class="buscador">
            ${icono('search')}<label for="filtro-texto" class="oculto-visual">Buscar producto</label>
            <input
              id="filtro-texto"
              class="entrada"
              placeholder="Buscar por nombre, código o PLU…"
              value="${filtros.texto}"
            />
          </div>
          <div class="campo">
            <label for="filtro-cat">Categoría</label>
            <select id="filtro-cat" class="entrada">
              <option value="">Todas</option>
              ${estado.categoriasProducto.map((c) => html`<option value="${c.id}" ${String(c.id) === filtros.categoria_id ? crudo('selected') : ''}>${c.nombre}</option>`)}
            </select>
          </div>
          <label class="casilla"
            ><input type="checkbox" id="filtro-inactivos" ${filtros.inactivos ? crudo('checked') : ''} /> Ver
            inactivos</label
          >
        </div>
        <div id="lista"></div>`,
    );
    $('#nuevo', contenedor).addEventListener('click', () => editar(null));
    $('#precios', contenedor).addEventListener('click', actualizarPrecios);
    $('#importar', contenedor).addEventListener('click', importar);
    $('#exportar', contenedor).addEventListener('click', exportar);
    $('#filtro-texto', contenedor).addEventListener('input', (e) => {
      filtros.texto = e.target.value;
      renderLista();
    });
    $('#filtro-cat', contenedor).addEventListener('change', (e) => {
      filtros.categoria_id = e.target.value;
      renderLista();
    });
    $('#filtro-inactivos', contenedor).addEventListener('change', (e) => {
      filtros.inactivos = e.target.checked;
      renderLista();
    });
    renderLista();
  }

  function renderLista() {
    const lista = $('#lista', contenedor);
    if (!productos.length) {
      pintar(
        lista,
        estadoVacio({
          icono: 'package',
          titulo: 'Todavía no hay productos',
          texto: 'Cargá tu primer producto o importá tu lista desde una planilla de Excel.',
          accion: 'Cargar un producto',
        }),
      );
      $('[data-accion-vacio]', lista).addEventListener('click', () => editar(null));
      return;
    }
    const filas = visibles();
    pintar(
      lista,
      html`<p class="descripcion">
          ${filas.length}
          productos${seleccion.size ? ` · ${seleccion.size} seleccionados para actualizar precios` : ''}
        </p>
        <div class="tabla-envoltura" style="max-height: calc(100vh - 250px)">
          <table class="tabla">
            <thead>
              <tr>
                <th style="width: 36px">
                  <label class="oculto-visual" for="sel-todos">Seleccionar todos</label
                  ><input type="checkbox" id="sel-todos" />
                </th>
                <th>Nombre</th>
                <th>Categoría</th>
                <th>Código / PLU</th>
                <th class="num">Precio</th>
                <th class="num">Costo</th>
                <th class="num">Margen</th>
                <th class="num">Stock</th>
                <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              ${filas.map((p) => {
                const margen = p.costo ? Math.round(((p.precio - p.costo) * 10000) / p.costo) : null;
                return html`<tr class="${p.activo ? '' : 'inactivo'}">
                  <td>
                    <input
                      type="checkbox"
                      data-sel="${p.id}"
                      aria-label="Seleccionar ${p.nombre}"
                      ${seleccion.has(p.id) ? crudo('checked') : ''}
                    />
                  </td>
                  <td>
                    <strong>${p.nombre}</strong
                    >${p.activo ? '' : html` <span class="insignia">Inactivo</span>`}
                  </td>
                  <td>${p.categoria ?? '—'}</td>
                  <td>
                    ${p.codigo_barras ?? ''}${p.plu ? html`<span class="insignia insignia-info">PLU ${p.plu}</span>` : ''}
                  </td>
                  <td class="num"><strong>${pesos(p.precio)}</strong>${p.unidad === 'kg' ? '/kg' : ''}</td>
                  <td class="num">${p.costo != null ? pesos(p.costo) : '—'}</td>
                  <td class="num">${margen != null ? formatearPorcentaje(margen) : '—'}</td>
                  <td class="num">
                    ${p.stock_actual < 0 ? html`<span class="insignia insignia-peligro">${cantidad(p.stock_actual, p.unidad)}</span>` : cantidad(p.stock_actual, p.unidad)}
                  </td>
                  <td class="acciones-fila">
                    <button
                      class="btn btn-fantasma btn-icono btn-chico"
                      data-hist="${p.id}"
                      aria-label="Historial de precios de ${p.nombre}"
                      title="Historial de precios"
                    >
                      ${icono('history')}
                    </button>
                    <button class="btn btn-chico" data-editar="${p.id}">${icono('pencil')} Editar</button>
                  </td>
                </tr>`;
              })}
            </tbody>
          </table>
        </div>`,
    );
    $$('[data-editar]', lista).forEach((b) =>
      b.addEventListener('click', () => editar(productos.find((p) => p.id === Number(b.dataset.editar)))),
    );
    $$('[data-hist]', lista).forEach((b) =>
      b.addEventListener('click', () => historial(Number(b.dataset.hist))),
    );
    $$('[data-sel]', lista).forEach((c) =>
      c.addEventListener('change', () => {
        if (c.checked) seleccion.add(Number(c.dataset.sel));
        else seleccion.delete(Number(c.dataset.sel));
        $('.descripcion', lista).textContent =
          `${filas.length} productos${seleccion.size ? ` · ${seleccion.size} seleccionados para actualizar precios` : ''}`;
      }),
    );
    $('#sel-todos', lista).addEventListener('change', (e) => {
      for (const p of filas) {
        if (e.target.checked) seleccion.add(p.id);
        else seleccion.delete(p.id);
      }
      renderLista();
    });
  }

  // ------------------------------------------------------------------ Alta / edición

  async function editar(p) {
    const nuevo = !p;
    const m = abrirModal({
      titulo: nuevo ? 'Nuevo producto' : `Editar ${p.nombre}`,
      iconoTitulo: 'package',
      ancho: 'ancho',
      etiqueta: 'producto',
      contenido: html`<form class="formulario" id="form-producto" novalidate>
        <div class="fila-campos">
          <div class="campo" style="grid-column: span 2">
            <label for="p-nombre">Nombre *</label
            ><input id="p-nombre" class="entrada" value="${p?.nombre ?? ''}" maxlength="80" autofocus />
          </div>
          <div class="campo">
            <label for="p-cat">Categoría</label
            ><select id="p-cat" class="entrada">
              <option value="">Sin categoría</option>
              ${estado.categoriasProducto.filter((c) => c.activo || c.id === p?.categoria_id).map((c) => html`<option value="${c.id}" ${c.id === p?.categoria_id ? crudo('selected') : ''}>${c.nombre}</option>`)}
            </select>
          </div>
        </div>
        <div class="fila-campos">
          <div class="campo">
            <label for="p-unidad">Se vende por</label
            ><select id="p-unidad" class="entrada">
              <option value="kg" ${p?.unidad !== 'unidad' ? crudo('selected') : ''}>Kilo (kg)</option>
              <option value="unidad" ${p?.unidad === 'unidad' ? crudo('selected') : ''}>Unidad</option>
            </select>
          </div>
          <div class="campo">
            <label for="p-precio" id="p-precio-etq">Precio de venta *</label
            ><input
              id="p-precio"
              class="entrada entrada-numero"
              inputmode="decimal"
              value="${p ? pesosEditable(p.precio) : ''}"
            />
          </div>
          <div class="campo">
            <label for="p-costo">Costo (opcional)</label
            ><input
              id="p-costo"
              class="entrada entrada-numero"
              inputmode="decimal"
              value="${p?.costo != null ? pesosEditable(p.costo) : ''}"
            />
          </div>
        </div>
        <div class="fila-campos">
          <div class="campo">
            <label for="p-codigo">Código de barras propio</label
            ><input id="p-codigo" class="entrada" value="${p?.codigo_barras ?? ''}" autocomplete="off" />
            <span class="ayuda-campo">Para productos envasados. Podés escanearlo acá.</span>
          </div>
          <div class="campo">
            <label for="p-plu">PLU de balanza</label
            ><input id="p-plu" class="entrada" inputmode="numeric" value="${p?.plu ?? ''}" />
            <span class="ayuda-campo">El número del producto en la balanza.</span>
          </div>
          <div class="campo">
            <label for="p-minimo">Stock mínimo</label
            ><input
              id="p-minimo"
              class="entrada entrada-numero"
              inputmode="decimal"
              value="${p ? (p.unidad === 'kg' ? kgEditable(p.stock_minimo) : p.stock_minimo) : ''}"
            />
            <span class="ayuda-campo">Avisa cuando queda menos.</span>
          </div>
          ${nuevo ? html`<div class="campo"><label for="p-stock">Stock inicial</label><input id="p-stock" class="entrada entrada-numero" inputmode="decimal" /></div>` : ''}
        </div>
        ${nuevo ? '' : html`<label class="casilla"><input type="checkbox" id="p-activo" ${p.activo ? crudo('checked') : ''} /> Producto activo (se puede vender)</label>`}
        ${nuevo ? '' : html`<p class="ayuda-campo">${icono('lock')} Cambiar el precio de venta pide el PIN del dueño y queda en el historial.</p>`}
        <p id="p-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
        <button type="submit" hidden></button>
      </form>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('save')} Guardar</button>`,
    });
    const d = m.dialogo;
    const unidad = $('#p-unidad', d);
    const etiquetaPrecio = () =>
      ($('#p-precio-etq', d).textContent =
        unidad.value === 'kg' ? 'Precio de venta por kg *' : 'Precio de venta por unidad *');
    unidad.addEventListener('change', etiquetaPrecio);
    etiquetaPrecio();
    const guardar = async (e) => {
      e?.preventDefault();
      const err = (t) => ($('#p-error', d).textContent = t);
      const esKg = unidad.value === 'kg';
      const precio = parsearPesos($('#p-precio', d).value);
      if (!$('#p-nombre', d).value.trim()) return err('Escribí el nombre del producto.');
      if (precio == null || precio < 0) return err('El precio no es válido.');
      const costoTexto = $('#p-costo', d).value.trim();
      const costo = costoTexto ? parsearPesos(costoTexto) : null;
      if (costoTexto && (costo == null || costo < 0)) return err('El costo no es válido.');
      const leerCant = (t) => (t.trim() === '' ? 0 : esKg ? parsearKg(t) : Number(t));
      const minimo = leerCant($('#p-minimo', d).value);
      if (minimo == null || !Number.isInteger(minimo) || minimo < 0)
        return err('El stock mínimo no es válido.');
      const pluTexto = $('#p-plu', d).value.trim();
      const datos = {
        nombre: $('#p-nombre', d).value.trim(),
        categoria_id: $('#p-cat', d).value ? Number($('#p-cat', d).value) : null,
        unidad: unidad.value,
        precio,
        costo,
        codigo_barras: $('#p-codigo', d).value.trim() || null,
        plu: pluTexto ? Number(pluTexto) : null,
        stock_minimo: minimo,
      };
      if (pluTexto && !Number.isInteger(datos.plu)) return err('El PLU debe ser un número.');
      try {
        if (nuevo) {
          const stock = leerCant($('#p-stock', d).value);
          if (stock == null || !Number.isInteger(stock)) return err('El stock inicial no es válido.');
          await post('/productos', { ...datos, stock_inicial: stock });
        } else {
          datos.activo = $('#p-activo', d).checked;
          await put(`/productos/${p.id}`, datos);
        }
        m.cerrar(true);
      } catch (e2) {
        if (!e2.cancelado) err(e2.message);
      }
    };
    $('#form-producto', d).addEventListener('submit', guardar);
    $('[data-aceptar]', d).addEventListener('click', guardar);
    if (await m.resultado) {
      exito(nuevo ? 'Producto creado.' : 'Producto guardado.');
      await cargar();
      renderLista();
    }
  }

  async function historial(id) {
    const p = productos.find((x) => x.id === id);
    const h = await get(`/productos/${id}/historial`).catch(mostrarError);
    if (!h) return;
    abrirModal({
      titulo: `Historial de precios · ${p.nombre}`,
      iconoTitulo: 'history',
      ancho: 'ancho',
      contenido: html`<div class="tabla-envoltura" style="max-height: 420px">
        <table class="tabla">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Motivo</th>
              <th class="num">Precio anterior</th>
              <th class="num">Precio nuevo</th>
              <th class="num">Costo</th>
            </tr>
          </thead>
          <tbody>
            ${h.map(
              (r) =>
                html`<tr>
                  <td>${fechaHora(r.fecha)}</td>
                  <td>${r.motivo}</td>
                  <td class="num">${r.precio_anterior != null ? pesos(r.precio_anterior) : '—'}</td>
                  <td class="num">
                    <strong>${r.precio_nuevo != null ? pesos(r.precio_nuevo) : '—'}</strong>
                  </td>
                  <td class="num">${r.costo_nuevo != null ? pesos(r.costo_nuevo) : '—'}</td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>`,
      pie: html`<button class="btn btn-primario" data-cerrar autofocus>Cerrar</button>`,
    });
  }

  // ------------------------------------------------------------------ Actualización masiva

  async function actualizarPrecios() {
    const regla = estado.configuracion.redondeo;
    let vista = null;
    const m = abrirModal({
      titulo: 'Actualizar precios',
      iconoTitulo: 'percent',
      ancho: 'muy-ancho',
      etiqueta: 'precios',
      contenido: html`<div class="fila-campos">
          <div class="campo">
            <label for="m-modo">Tipo de cambio</label
            ><select id="m-modo" class="entrada">
              <option value="porcentaje">Porcentaje (%)</option>
              <option value="monto">Monto fijo ($)</option>
            </select>
          </div>
          <div class="campo">
            <label for="m-valor">Valor (negativo para bajar)</label
            ><input
              id="m-valor"
              class="entrada entrada-numero"
              inputmode="decimal"
              placeholder="Ej.: 8"
              autofocus
            />
          </div>
          <div class="campo">
            <label for="m-alcance">¿A qué productos?</label
            ><select id="m-alcance" class="entrada">
              <option value="todos">Todos los activos</option>
              ${seleccion.size ? html`<option value="seleccion" selected>Los ${seleccion.size} seleccionados</option>` : ''}
              ${estado.categoriasProducto.map((c) => html`<option value="cat-${c.id}">Categoría: ${c.nombre}</option>`)}
            </select>
          </div>
          <label class="casilla"
            ><input type="checkbox" id="m-redondear" checked /> Redondear
            (${regla.modo === 'ninguno' ? 'sin redondeo' : `a ${pesos(regla.multiplo)}`})</label
          >
        </div>
        <div><button class="btn" id="m-previa">${icono('eye')} Ver vista previa</button></div>
        <div id="m-resultado"></div>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" id="m-aplicar" disabled>${icono('lock')} Aplicar cambios</button>`,
    });
    const d = m.dialogo;
    const parametros = () => {
      const modo = $('#m-modo', d).value;
      const valor =
        modo === 'porcentaje'
          ? parsearPorcentaje($('#m-valor', d).value)
          : parsearPesos($('#m-valor', d).value);
      const alcance = $('#m-alcance', d).value;
      const p = { modo, valor, redondear: $('#m-redondear', d).checked };
      if (alcance === 'seleccion') p.producto_ids = [...seleccion];
      else if (alcance.startsWith('cat-')) p.categoria_id = Number(alcance.slice(4));
      return p;
    };
    const previa = async () => {
      const p = parametros();
      if (!p.valor) return error('Escribí el valor del aumento.');
      try {
        vista = await post('/precios/previsualizar', p);
        pintar(
          $('#m-resultado', d),
          html`<p><strong>${vista.cambian}</strong> de ${vista.filas.length} productos cambian de precio.</p>
            <div class="tabla-envoltura" style="max-height: 330px">
              <table class="tabla">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Categoría</th>
                    <th class="num">Precio actual</th>
                    <th class="num">Precio nuevo</th>
                    <th class="num">Diferencia</th>
                  </tr>
                </thead>
                <tbody>
                  ${vista.filas.map(
                    (f) =>
                      html`<tr>
                        <td>${f.nombre}</td>
                        <td>${f.categoria ?? '—'}</td>
                        <td class="num">${pesos(f.precio_actual)}</td>
                        <td class="num"><strong>${pesos(f.precio_nuevo)}</strong></td>
                        <td class="num">${pesos(f.precio_nuevo - f.precio_actual)}</td>
                      </tr>`,
                  )}
                </tbody>
              </table>
            </div>`,
        );
        $('#m-aplicar', d).disabled = vista.cambian === 0;
      } catch (e) {
        mostrarError(e);
      }
    };
    $('#m-previa', d).addEventListener('click', previa);
    $('#m-valor', d).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        previa();
      }
    });
    for (const id of ['#m-modo', '#m-alcance', '#m-redondear'])
      $(id, d).addEventListener('change', () => ($('#m-aplicar', d).disabled = true));
    $('#m-valor', d).addEventListener('input', () => ($('#m-aplicar', d).disabled = true));
    $('#m-aplicar', d).addEventListener('click', async () => {
      try {
        const r = await post('/precios/aplicar', parametros());
        m.cerrar(r);
      } catch (e) {
        mostrarError(e);
      }
    });
    const r = await m.resultado;
    if (r) {
      exito(`Se actualizaron ${r.actualizados} precios (${r.descripcion}).`);
      seleccion.clear();
      await cargar();
      renderLista();
    }
  }

  // ------------------------------------------------------------------ Importar / exportar

  const filaPlanilla = (p) => ({
    nombre: p.nombre,
    categoria: p.categoria ?? '',
    unidad: p.unidad,
    precio: p.precio / 100,
    costo: p.costo != null ? p.costo / 100 : '',
    codigo_barras: p.codigo_barras ?? '',
    plu: p.plu ?? '',
    stock_minimo: p.unidad === 'kg' ? p.stock_minimo / 1000 : p.stock_minimo,
    stock: p.unidad === 'kg' ? p.stock_actual / 1000 : p.stock_actual,
    activo: p.activo ? 'si' : 'no',
  });

  async function exportar() {
    try {
      await exportarExcel(`productos-${estado.hoy}.xlsx`, [
        { nombre: 'Productos', filas: productos.map(filaPlanilla) },
      ]);
      exito('Planilla de productos descargada.');
    } catch (e) {
      mostrarError(e);
    }
  }

  async function importar() {
    let filas = null;
    const m = abrirModal({
      titulo: 'Importar productos desde planilla',
      iconoTitulo: 'upload',
      ancho: 'muy-ancho',
      etiqueta: 'importar',
      contenido: html`<p class="descripcion">
          Aceptamos Excel (.xlsx, .xls) o CSV. La primera fila tiene que tener los nombres de las columnas:
          <strong
            >nombre, categoria, unidad, precio, costo, codigo_barras, plu, stock_minimo, stock, activo</strong
          >. Solo nombre, unidad y precio son obligatorias. Si un producto ya existe (mismo código o mismo
          nombre) se actualiza.
        </p>
        <div class="barra-herramientas">
          <div class="campo" style="flex: 1">
            <label for="i-archivo">Archivo</label
            ><input id="i-archivo" type="file" class="entrada" accept=".xlsx,.xls,.csv" />
          </div>
          <button class="btn" id="i-modelo">${icono('download')} Descargar planilla modelo</button>
        </div>
        <div id="i-resultado"></div>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" id="i-aplicar" disabled>${icono('check')} Importar</button>`,
    });
    const d = m.dialogo;
    $('#i-modelo', d).addEventListener('click', () =>
      exportarExcel('modelo-productos.xlsx', [
        {
          nombre: 'Productos',
          filas: [
            {
              nombre: 'Asado de tira',
              categoria: 'Vacuno',
              unidad: 'kg',
              precio: 13900,
              costo: 9800,
              codigo_barras: '',
              plu: 1,
              stock_minimo: 8,
              stock: 25,
              activo: 'si',
            },
            {
              nombre: 'Carbón 4 kg',
              categoria: 'Almacén',
              unidad: 'unidad',
              precio: 5500,
              costo: 3800,
              codigo_barras: '7790001000019',
              plu: '',
              stock_minimo: 10,
              stock: 30,
              activo: 'si',
            },
          ],
        },
      ]).catch(mostrarError),
    );
    $('#i-archivo', d).addEventListener('change', async (e) => {
      const archivo = e.target.files[0];
      if (!archivo) return;
      const res = $('#i-resultado', d);
      pintar(res, html`<p>Leyendo la planilla…</p>`);
      try {
        filas = await leerPlanilla(archivo);
        const v = await post('/productos/importar', { filas, aplicar: false });
        pintar(
          res,
          html`<div class="grilla grilla-4">
              <div class="kpi">
                <div class="kpi-etiqueta">Filas</div>
                <div class="kpi-valor">${v.total}</div>
              </div>
              <div class="kpi">
                <div class="kpi-etiqueta">Nuevos</div>
                <div class="kpi-valor">${v.nuevos}</div>
              </div>
              <div class="kpi">
                <div class="kpi-etiqueta">Se actualizan</div>
                <div class="kpi-valor">${v.actualizados}</div>
                <div class="kpi-pie">${v.cambian_precio} cambian de precio</div>
              </div>
              <div class="kpi">
                <div class="kpi-etiqueta">Con errores</div>
                <div class="kpi-valor ${v.errores.length ? 'baja' : ''}">${v.errores.length}</div>
              </div>
            </div>
            ${
              v.errores.length
                ? html`<div class="aviso aviso-aviso">
                      ${icono('triangle-alert')}
                      <div>
                        Las filas con errores no se importan. Corregilas en la planilla y volvé a cargarla, o
                        importá solo las correctas.
                      </div>
                    </div>
                    <div class="tabla-envoltura" style="max-height: 260px">
                      <table class="tabla">
                        <thead>
                          <tr>
                            <th>Fila</th>
                            <th>Producto</th>
                            <th>Problema</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${v.errores.map(
                            (er) =>
                              html`<tr>
                                <td>${er.fila}</td>
                                <td>${er.nombre}</td>
                                <td>${er.mensajes.join(' ')}</td>
                              </tr>`,
                          )}
                        </tbody>
                      </table>
                    </div>`
                : html`<div class="aviso aviso-exito">
                    ${icono('circle-check')}
                    <div>La planilla está bien. Podés importarla.</div>
                  </div>`
            }
            ${v.cambian_precio ? html`<p class="ayuda-campo">${icono('lock')} Como cambian precios, se va a pedir el PIN del dueño.</p>` : ''}`,
        );
        $('#i-aplicar', d).disabled = v.nuevos + v.actualizados === 0;
      } catch (err) {
        pintar(
          res,
          html`<div class="aviso aviso-peligro">
            ${icono('circle-alert')}
            <div>${err.message}</div>
          </div>`,
        );
      }
    });
    $('#i-aplicar', d).addEventListener('click', async () => {
      try {
        const r = await post('/productos/importar', { filas, aplicar: true });
        m.cerrar(r);
      } catch (e) {
        mostrarError(e);
      }
    });
    const r = await m.resultado;
    if (r) {
      exito(`Importación lista: ${r.nuevos} nuevos y ${r.actualizados} actualizados.`);
      await recargarEstado();
      await cargar();
      render();
    }
  }

  await cargar();
  render();
  let abrirImportacion = false;
  try {
    abrirImportacion = sessionStorage.getItem('abrir-importacion') === '1';
    sessionStorage.removeItem('abrir-importacion');
  } catch {
    /* sin almacenamiento */
  }
  if (abrirImportacion) importar();
  return {
    teclas(e) {
      if (e.key === 'F4') {
        e.preventDefault();
        $('#filtro-texto', contenedor)?.focus();
      }
    },
  };
}
