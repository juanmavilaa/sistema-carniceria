// Mercadería: ingreso directo, ingreso por desposte (media res, cerdo, pollo…) y plantillas de desposte.
import { get, post, put } from '../api.js';
import { estado } from '../estado.js';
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
  formatearKg,
  formatearPorcentaje,
  html,
  icono,
  kgEditable,
  mostrarError,
  parsearKg,
  parsearPesos,
  parsearPorcentaje,
  pesos,
  pintar,
} from '../ui.js';

export async function montar(contenedor) {
  let pestania = 'directo';
  let productos = [];
  let proveedores = [];
  let plantillas = [];
  let filasDirecto = [{ producto: '', cantidad: '', costo: '' }];
  let desposte = null;

  async function cargar() {
    [productos, proveedores, plantillas] = await Promise.all([
      get('/productos?activo=true'),
      get('/proveedores'),
      get('/plantillas'),
    ]);
  }

  const productoPorNombre = (nombre) =>
    productos.find((p) => p.nombre.toLowerCase() === String(nombre).trim().toLowerCase());
  const opcionesProveedor = (sel = '') =>
    html`<option value="">Sin proveedor</option>
      ${proveedores.filter((p) => p.activo).map((p) => html`<option value="${p.id}" ${String(p.id) === String(sel) ? crudo('selected') : ''}>${p.razon_social}</option>`)}`;

  function render() {
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('truck')} Mercadería</h1>
          <div class="acciones">
            ${botonAyuda('Cuando llega mercadería, cargala acá para que suba el stock. "Ingreso directo" es para productos sueltos (cajas de pollo, carbón, etc.). "Desposte" es para una pieza entera (media res, cerdo): cargás el peso total, el sistema reparte los kilos entre los cortes según la plantilla y vos podés corregirlos antes de confirmar.')}
          </div>
        </div>
        <datalist id="lista-productos">
          ${productos.map((p) => html`<option value="${p.nombre}"></option>`)}
        </datalist>
        <div class="pestanias" role="tablist">
          ${[
            ['directo', 'Ingreso directo', 'package'],
            ['desposte', 'Desposte', 'scissors'],
            ['plantillas', 'Plantillas de desposte', 'layers'],
            ['historial', 'Historial', 'history'],
          ].map(
            ([id, t, ic]) =>
              html`<button role="tab" data-p="${id}" aria-selected="${pestania === id ? 'true' : 'false'}">
                ${icono(ic)} ${t}
              </button>`,
          )}
        </div>
        <div id="m-cuerpo"></div>`,
    );
    $$('[data-p]', contenedor).forEach((b) =>
      b.addEventListener('click', () => {
        pestania = b.dataset.p;
        render();
      }),
    );
    const cuerpo = $('#m-cuerpo', contenedor);
    if (pestania === 'directo') renderDirecto(cuerpo);
    else if (pestania === 'desposte') renderDesposte(cuerpo);
    else if (pestania === 'plantillas') renderPlantillas(cuerpo);
    else renderHistorial(cuerpo);
  }

  // ------------------------------------------------------------------ Ingreso directo

  function renderDirecto(cuerpo) {
    pintar(
      cuerpo,
      html`<div class="tarjeta">
        <form class="formulario" id="f-directo" novalidate>
          <div class="fila-campos">
            <div class="campo">
              <label for="d-proveedor">Proveedor</label
              ><select id="d-proveedor" class="entrada">
                ${opcionesProveedor()}
              </select>
            </div>
            <div class="campo">
              <label for="d-fecha">Fecha</label
              ><input id="d-fecha" type="date" class="entrada" value="${estado.hoy}" max="${estado.hoy}" />
            </div>
          </div>
          <div class="tabla-envoltura">
            <table class="tabla">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th class="num" style="width: 170px">Cantidad (kg o u.)</th>
                  <th class="num" style="width: 190px">Costo por kg / unidad</th>
                  <th class="num">Subtotal</th>
                  <th><span class="oculto-visual">Quitar</span></th>
                </tr>
              </thead>
              <tbody>
                ${filasDirecto.map(
                  (f, i) =>
                    html`<tr>
                      <td>
                        <label class="oculto-visual" for="d-prod-${i}">Producto ${i + 1}</label
                        ><input
                          id="d-prod-${i}"
                          class="entrada"
                          list="lista-productos"
                          data-campo="producto"
                          data-i="${i}"
                          value="${f.producto}"
                          placeholder="Escribí y elegí…"
                        />
                      </td>
                      <td>
                        <label class="oculto-visual" for="d-cant-${i}">Cantidad ${i + 1}</label
                        ><input
                          id="d-cant-${i}"
                          class="entrada entrada-numero"
                          inputmode="decimal"
                          data-campo="cantidad"
                          data-i="${i}"
                          value="${f.cantidad}"
                        />
                      </td>
                      <td>
                        <label class="oculto-visual" for="d-costo-${i}">Costo ${i + 1}</label
                        ><input
                          id="d-costo-${i}"
                          class="entrada entrada-numero"
                          inputmode="decimal"
                          data-campo="costo"
                          data-i="${i}"
                          value="${f.costo}"
                          placeholder="Opcional"
                        />
                      </td>
                      <td class="num" data-sub="${i}">—</td>
                      <td>
                        <button
                          type="button"
                          class="btn btn-fantasma btn-icono btn-chico"
                          data-quitar="${i}"
                          aria-label="Quitar fila ${i + 1}"
                        >
                          ${icono('x')}
                        </button>
                      </td>
                    </tr>`,
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="3">Total</td>
                  <td class="num" id="d-total">—</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div>
            <button type="button" class="btn" id="d-agregar">${icono('plus')} Agregar otro producto</button>
          </div>
          <fieldset class="tarjeta" style="margin: 0">
            <legend class="oculto-visual">Compra</legend>
            <label class="casilla"
              ><input type="checkbox" id="d-compra" /> Registrar también la compra al proveedor (para la
              cuenta corriente)</label
            >
            <div class="fila-campos" id="d-compra-datos" hidden>
              <div class="campo">
                <label for="d-comprobante">N° de factura o remito</label
                ><input id="d-comprobante" class="entrada" />
              </div>
              <div class="campo">
                <label for="d-total-compra">Total de la compra</label
                ><input
                  id="d-total-compra"
                  class="entrada entrada-numero"
                  inputmode="decimal"
                  placeholder="Si se deja vacío, usa el total calculado"
                />
              </div>
            </div>
          </fieldset>
          <div class="campo"><label for="d-notas">Notas</label><input id="d-notas" class="entrada" /></div>
          <div>
            <button class="btn btn-primario btn-grande" type="submit">
              ${icono('check')} Guardar ingreso
            </button>
          </div>
        </form>
      </div>`,
    );
    const leerFila = (f) => {
      const p = productoPorNombre(f.producto);
      if (!p) return null;
      const cant = p.unidad === 'kg' ? parsearKg(f.cantidad) : Number(f.cantidad);
      const costo = f.costo.trim() ? parsearPesos(f.costo) : null;
      return { p, cant, costo };
    };
    const actualizar = () => {
      let total = 0;
      filasDirecto.forEach((f, i) => {
        const r = leerFila(f);
        const celda = $(`[data-sub="${i}"]`, cuerpo);
        if (r && r.cant > 0 && r.costo != null) {
          const sub = r.p.unidad === 'kg' ? Math.round((r.costo * r.cant) / 1000) : r.costo * r.cant;
          total += sub;
          celda.textContent = pesos(sub);
        } else celda.textContent = r ? (r.p.unidad === 'kg' ? 'por kg' : 'por unidad') : '—';
      });
      $('#d-total', cuerpo).textContent = pesos(total);
      return total;
    };
    $$('[data-campo]', cuerpo).forEach((inp) =>
      inp.addEventListener('input', () => {
        filasDirecto[Number(inp.dataset.i)][inp.dataset.campo] = inp.value;
        actualizar();
      }),
    );
    $$('[data-quitar]', cuerpo).forEach((b) =>
      b.addEventListener('click', () => {
        filasDirecto.splice(Number(b.dataset.quitar), 1);
        if (!filasDirecto.length) filasDirecto.push({ producto: '', cantidad: '', costo: '' });
        renderDirecto(cuerpo);
      }),
    );
    $('#d-agregar', cuerpo).addEventListener('click', () => {
      filasDirecto.push({ producto: '', cantidad: '', costo: '' });
      renderDirecto(cuerpo);
      $(`#d-prod-${filasDirecto.length - 1}`, cuerpo).focus();
    });
    $('#d-compra', cuerpo).addEventListener(
      'change',
      (e) => ($('#d-compra-datos', cuerpo).hidden = !e.target.checked),
    );
    actualizar();
    $('#f-directo', cuerpo).addEventListener('submit', async (e) => {
      e.preventDefault();
      const items = [];
      for (const [i, f] of filasDirecto.entries()) {
        if (!f.producto.trim() && !f.cantidad.trim()) continue;
        const r = leerFila(f);
        if (!r) return error(`Fila ${i + 1}: elegí un producto de la lista.`);
        if (!r.cant || r.cant <= 0 || !Number.isInteger(r.cant))
          return error(`Fila ${i + 1}: la cantidad de "${r.p.nombre}" no es válida.`);
        if (f.costo.trim() && (r.costo == null || r.costo < 0))
          return error(`Fila ${i + 1}: el costo no es válido.`);
        items.push({ producto_id: r.p.id, cantidad: r.cant, costo_unitario: r.costo });
      }
      if (!items.length) return error('Agregá al menos un producto.');
      const proveedorId = $('#d-proveedor', cuerpo).value ? Number($('#d-proveedor', cuerpo).value) : null;
      const datos = {
        items,
        proveedor_id: proveedorId,
        fecha: $('#d-fecha', cuerpo).value || null,
        notas: $('#d-notas', cuerpo).value || null,
      };
      if ($('#d-compra', cuerpo).checked) {
        const totalTexto = $('#d-total-compra', cuerpo).value.trim();
        datos.compra = {
          numero_comprobante: $('#d-comprobante', cuerpo).value || null,
          total: totalTexto ? parsearPesos(totalTexto) : null,
        };
      }
      try {
        await post('/ingresos/directo', datos);
        exito('Ingreso de mercadería guardado. El stock ya está actualizado.');
        filasDirecto = [{ producto: '', cantidad: '', costo: '' }];
        await cargar();
        render();
      } catch (err) {
        mostrarError(err);
      }
    });
  }

  // ------------------------------------------------------------------ Desposte

  function renderDesposte(cuerpo) {
    if (!plantillas.filter((p) => p.activo).length) {
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'layers',
          titulo: 'No hay plantillas de desposte',
          texto: 'Creá una plantilla (por ejemplo "Media res") con el porcentaje de cada corte.',
          accion: 'Crear plantilla',
        }),
      );
      $('[data-accion-vacio]', cuerpo).addEventListener('click', () => editarPlantilla(null));
      return;
    }
    pintar(
      cuerpo,
      html`<div class="tarjeta">
        <form class="formulario" id="f-desposte" novalidate>
          <div class="fila-campos">
            <div class="campo">
              <label for="dp-plantilla">Pieza</label
              ><select id="dp-plantilla" class="entrada">
                ${plantillas.filter((p) => p.activo).map((p) => html`<option value="${p.id}" ${desposte?.plantilla_id === p.id ? crudo('selected') : ''}>${p.nombre}</option>`)}
              </select>
            </div>
            <div class="campo">
              <label for="dp-peso">Peso total (kg)</label
              ><input
                id="dp-peso"
                class="entrada entrada-numero"
                inputmode="decimal"
                value="${desposte ? kgEditable(desposte.peso_total) : ''}"
                placeholder="Ej.: 110,5"
              />
            </div>
            <div class="campo">
              <label for="dp-costo">Costo total ($)</label
              ><input
                id="dp-costo"
                class="entrada entrada-numero"
                inputmode="decimal"
                value="${desposte?.costo_texto ?? ''}"
                placeholder="Opcional"
              />
            </div>
            <div class="campo">
              <label for="dp-proveedor">Proveedor</label
              ><select id="dp-proveedor" class="entrada">
                ${opcionesProveedor(desposte?.proveedor_id)}
              </select>
            </div>
          </div>
          <div><button class="btn" type="submit">${icono('calculator')} Calcular cortes</button></div>
          <div id="dp-resultado"></div>
        </form>
      </div>`,
    );
    $('#f-desposte', cuerpo).addEventListener('submit', async (e) => {
      e.preventDefault();
      const peso = parsearKg($('#dp-peso', cuerpo).value);
      if (!peso || peso <= 0) return error('Escribí el peso total de la pieza.');
      const costoTexto = $('#dp-costo', cuerpo).value.trim();
      const costo = costoTexto ? parsearPesos(costoTexto) : null;
      if (costoTexto && (costo == null || costo < 0)) return error('El costo no es válido.');
      try {
        const calc = await post('/desposte/calcular', {
          plantilla_id: Number($('#dp-plantilla', cuerpo).value),
          peso_total: peso,
          costo_total: costo,
        });
        desposte = {
          plantilla_id: calc.plantilla.id,
          peso_total: peso,
          costo_total: costo,
          costo_texto: costoTexto,
          proveedor_id: $('#dp-proveedor', cuerpo).value,
          cortes: calc.cortes.map((c) => ({ ...c, texto: kgEditable(c.cantidad) })),
        };
        renderCortes(cuerpo);
      } catch (err) {
        mostrarError(err);
      }
    });
    if (desposte) renderCortes(cuerpo);
  }

  function renderCortes(cuerpo) {
    const res = $('#dp-resultado', cuerpo);
    pintar(
      res,
      html`<p class="descripcion">
          Revisá los kilos de cada corte: podés corregirlos con lo que realmente salió. Lo que no se asigna es
          merma. El costo se reparte según el valor de venta de cada corte.
        </p>
        <div class="tabla-envoltura">
          <table class="tabla">
            <thead>
              <tr>
                <th>Corte</th>
                <th class="num">% plantilla</th>
                <th class="num">Costo estimado por kg</th>
                <th class="num" style="width: 190px">Kilos</th>
              </tr>
            </thead>
            <tbody>
              ${desposte.cortes.map(
                (c, i) =>
                  html`<tr>
                    <td>${c.producto}</td>
                    <td class="num">${formatearPorcentaje(c.porcentaje)}</td>
                    <td class="num">${c.costo_unitario != null ? pesos(c.costo_unitario) : '—'}</td>
                    <td>
                      <label class="oculto-visual" for="dp-c-${i}">Kilos de ${c.producto}</label
                      ><input
                        id="dp-c-${i}"
                        class="entrada entrada-numero"
                        inputmode="decimal"
                        data-corte="${i}"
                        value="${c.texto}"
                      />
                    </td>
                  </tr>`,
              )}
            </tbody>
            <tfoot>
              <tr>
                <td>Aprovechable</td>
                <td></td>
                <td></td>
                <td class="num" id="dp-aprov">—</td>
              </tr>
              <tr>
                <td>Merma</td>
                <td></td>
                <td></td>
                <td class="num" id="dp-merma">—</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div class="total-linea" id="dp-costo-kg"></div>
        <label class="casilla"
          ><input type="checkbox" id="dp-compra" /> Registrar también la compra al proveedor</label
        >
        <div class="campo" id="dp-compra-datos" hidden>
          <label for="dp-comprobante">N° de factura o remito</label
          ><input id="dp-comprobante" class="entrada" />
        </div>
        <p id="dp-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
        <div>
          <button type="button" class="btn btn-primario btn-grande" id="dp-confirmar">
            ${icono('check')} Confirmar ingreso
          </button>
        </div>`,
    );
    const actualizar = () => {
      let aprov = 0;
      let ok = true;
      desposte.cortes.forEach((c) => {
        const g = c.texto.trim() === '' ? 0 : parsearKg(c.texto);
        if (g == null || g < 0) ok = false;
        else aprov += g;
      });
      const merma = desposte.peso_total - aprov;
      $('#dp-aprov', res).textContent = ok ? formatearKg(aprov) : '—';
      $('#dp-merma', res).textContent = ok
        ? `${formatearKg(merma)} (${formatearPorcentaje(Math.round((merma * 10000) / desposte.peso_total))})`
        : '—';
      $('#dp-merma', res).style.color = merma < 0 ? 'var(--peligro)' : '';
      $('#dp-error', res).textContent = !ok
        ? 'Hay kilos que no son válidos.'
        : merma < 0
          ? 'Los cortes suman más que el peso total.'
          : '';
      $('#dp-costo-kg', res).innerHTML =
        desposte.costo_total && aprov > 0
          ? `<span>Costo por kg aprovechable</span><strong>${pesos(Math.round((desposte.costo_total * 1000) / aprov))}</strong>`
          : '';
      return ok && merma >= 0;
    };
    $$('[data-corte]', res).forEach((inp) =>
      inp.addEventListener('input', () => {
        desposte.cortes[Number(inp.dataset.corte)].texto = inp.value;
        actualizar();
      }),
    );
    $('#dp-compra', res).addEventListener(
      'change',
      (e) => ($('#dp-compra-datos', res).hidden = !e.target.checked),
    );
    actualizar();
    $('#dp-confirmar', res).addEventListener('click', async () => {
      if (!actualizar()) return;
      const proveedor = $('#dp-proveedor', cuerpo).value;
      const datos = {
        plantilla_id: desposte.plantilla_id,
        peso_total: desposte.peso_total,
        costo_total: desposte.costo_total,
        proveedor_id: proveedor ? Number(proveedor) : null,
        cortes: desposte.cortes.map((c) => ({
          producto_id: c.producto_id,
          cantidad: c.texto.trim() === '' ? 0 : parsearKg(c.texto),
        })),
      };
      if ($('#dp-compra', res).checked)
        datos.compra = { numero_comprobante: $('#dp-comprobante', res).value || null };
      try {
        const ing = await post('/ingresos/desposte', datos);
        exito(
          `Desposte guardado: ${ing.items.length} cortes ingresados al stock. Merma: ${formatearKg(ing.merma)}.`,
        );
        desposte = null;
        await cargar();
        render();
      } catch (err) {
        mostrarError(err);
      }
    });
  }

  // ------------------------------------------------------------------ Plantillas

  function renderPlantillas(cuerpo) {
    pintar(
      cuerpo,
      html`<div class="barra-herramientas">
          <button class="btn btn-primario" id="pl-nueva">${icono('plus')} Nueva plantilla</button>
        </div>
        ${
          plantillas.length
            ? html`<div class="grilla grilla-3">
                ${plantillas.map(
                  (p) =>
                    html`<div class="tarjeta" style="margin: 0">
                      <div class="tarjeta-titulo">
                        <h3>${p.nombre}</h3>
                        ${p.activo ? '' : html`<span class="insignia">Inactiva</span>`}
                        <div class="acciones">
                          <button class="btn btn-chico" data-editar="${p.id}">
                            ${icono('pencil')} Editar
                          </button>
                        </div>
                      </div>
                      <p class="descripcion">
                        ${p.cortes.length} cortes · Merma ${formatearPorcentaje(p.merma)}
                      </p>
                      <p class="ayuda-campo">
                        ${p.cortes
                          .slice(0, 6)
                          .map((c) => c.producto)
                          .join(', ')}${p.cortes.length > 6 ? '…' : ''}
                      </p>
                    </div>`,
                )}
              </div>`
            : estadoVacio({
                icono: 'layers',
                titulo: 'No hay plantillas',
                texto: 'Una plantilla indica qué porcentaje de cada corte sale de una pieza entera.',
              })
        }`,
    );
    $('#pl-nueva', cuerpo).addEventListener('click', () => editarPlantilla(null));
    $$('[data-editar]', cuerpo).forEach((b) =>
      b.addEventListener('click', () =>
        editarPlantilla(plantillas.find((p) => p.id === Number(b.dataset.editar))),
      ),
    );
  }

  async function editarPlantilla(pl) {
    const porKg = productos.filter((p) => p.unidad === 'kg');
    let cortes = pl
      ? pl.cortes.map((c) => ({ producto: c.producto, pct: String(c.porcentaje / 100).replace('.', ',') }))
      : [{ producto: '', pct: '' }];
    const m = abrirModal({
      titulo: pl ? `Editar plantilla · ${pl.nombre}` : 'Nueva plantilla de desposte',
      iconoTitulo: 'layers',
      ancho: 'ancho',
      etiqueta: 'plantilla',
      contenido: html`<datalist id="lista-kg">
          ${porKg.map((p) => html`<option value="${p.nombre}"></option>`)}
        </datalist>
        <div class="fila-campos">
          <div class="campo">
            <label for="pl-nombre">Nombre</label
            ><input
              id="pl-nombre"
              class="entrada"
              value="${pl?.nombre ?? ''}"
              placeholder="Ej.: Media res"
              autofocus
            />
          </div>
          <div class="campo">
            <label for="pl-merma">Merma (%)</label
            ><input
              id="pl-merma"
              class="entrada entrada-numero"
              inputmode="decimal"
              value="${pl ? String(pl.merma / 100).replace('.', ',') : ''}"
            />
          </div>
          ${pl ? html`<label class="casilla"><input type="checkbox" id="pl-activo" ${pl.activo ? crudo('checked') : ''} /> Activa</label>` : ''}
        </div>
        <div id="pl-cortes"></div>
        <div class="total-linea" style="font-size: 1.1rem">
          <span>Suma (cortes + merma)</span><strong id="pl-suma">—</strong>
        </div>
        <p id="pl-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('save')} Guardar</button>`,
    });
    const d = m.dialogo;
    const suma = () => {
      let s = parsearPorcentaje($('#pl-merma', d).value || '0') ?? NaN;
      for (const c of cortes) s += parsearPorcentaje(c.pct || '0') ?? NaN;
      return s;
    };
    const actualizarSuma = () => {
      const s = suma();
      const el = $('#pl-suma', d);
      el.textContent = Number.isNaN(s) ? '—' : formatearPorcentaje(s);
      el.style.color = s === 10000 ? 'var(--exito)' : 'var(--peligro)';
    };
    const pintarCortes = () => {
      pintar(
        $('#pl-cortes', d),
        html`<div class="tabla-envoltura">
            <table class="tabla">
              <thead>
                <tr>
                  <th>Corte (producto por kg)</th>
                  <th class="num" style="width: 140px">%</th>
                  <th><span class="oculto-visual">Quitar</span></th>
                </tr>
              </thead>
              <tbody>
                ${cortes.map(
                  (c, i) =>
                    html`<tr>
                      <td>
                        <label class="oculto-visual" for="pl-p-${i}">Corte ${i + 1}</label
                        ><input
                          id="pl-p-${i}"
                          class="entrada"
                          list="lista-kg"
                          data-c="producto"
                          data-i="${i}"
                          value="${c.producto}"
                        />
                      </td>
                      <td>
                        <label class="oculto-visual" for="pl-pct-${i}">Porcentaje ${i + 1}</label
                        ><input
                          id="pl-pct-${i}"
                          class="entrada entrada-numero"
                          inputmode="decimal"
                          data-c="pct"
                          data-i="${i}"
                          value="${c.pct}"
                        />
                      </td>
                      <td>
                        <button
                          class="btn btn-fantasma btn-icono btn-chico"
                          data-q="${i}"
                          aria-label="Quitar corte ${i + 1}"
                        >
                          ${icono('x')}
                        </button>
                      </td>
                    </tr>`,
                )}
              </tbody>
            </table>
          </div>
          <button class="btn" id="pl-agregar" style="margin-top: 8px">
            ${icono('plus')} Agregar corte
          </button>`,
      );
      $$('[data-c]', d).forEach((inp) =>
        inp.addEventListener('input', () => {
          cortes[Number(inp.dataset.i)][inp.dataset.c] = inp.value;
          actualizarSuma();
        }),
      );
      $$('[data-q]', d).forEach((b) =>
        b.addEventListener('click', () => {
          cortes.splice(Number(b.dataset.q), 1);
          pintarCortes();
        }),
      );
      $('#pl-agregar', d).addEventListener('click', () => {
        cortes.push({ producto: '', pct: '' });
        pintarCortes();
        $(`#pl-p-${cortes.length - 1}`, d).focus();
      });
      actualizarSuma();
    };
    pintarCortes();
    $('#pl-merma', d).addEventListener('input', actualizarSuma);
    $('[data-aceptar]', d).addEventListener('click', async () => {
      const err = (t) => ($('#pl-error', d).textContent = t);
      const lista = [];
      for (const c of cortes.filter((x) => x.producto.trim() || x.pct.trim())) {
        const p = productoPorNombre(c.producto);
        if (!p) return err(`"${c.producto}" no es un producto. Elegilo de la lista.`);
        const pct = parsearPorcentaje(c.pct);
        if (!pct || pct <= 0) return err(`El porcentaje de "${p.nombre}" no es válido.`);
        lista.push({ producto_id: p.id, porcentaje: pct });
      }
      const merma = parsearPorcentaje($('#pl-merma', d).value || '0');
      const datos = { nombre: $('#pl-nombre', d).value.trim(), merma: merma ?? -1, cortes: lista };
      if (pl) datos.activo = $('#pl-activo', d).checked;
      try {
        if (pl) await put(`/plantillas/${pl.id}`, datos);
        else await post('/plantillas', datos);
        m.cerrar(true);
      } catch (e) {
        err(e.message);
      }
    });
    if (await m.resultado) {
      exito('Plantilla guardada.');
      await cargar();
      render();
    }
  }

  // ------------------------------------------------------------------ Historial

  async function renderHistorial(cuerpo) {
    const lista = await get('/ingresos');
    if (!lista.length) {
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'history',
          titulo: 'Todavía no hay ingresos',
          texto: 'Los ingresos de mercadería de los últimos 60 días aparecen acá.',
        }),
      );
      return;
    }
    pintar(
      cuerpo,
      html`<div class="tabla-envoltura">
        <table class="tabla">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Tipo</th>
              <th>Detalle</th>
              <th>Proveedor</th>
              <th class="num">Peso / ítems</th>
              <th class="num">Costo</th>
              <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            ${lista.map(
              (i) =>
                html`<tr>
                  <td>${fechaHora(i.fecha)}</td>
                  <td>
                    <span class="insignia ${i.tipo === 'desposte' ? 'insignia-info' : ''}"
                      >${i.tipo === 'desposte' ? 'Desposte' : 'Directo'}</span
                    >
                  </td>
                  <td>
                    ${i.descripcion}${i.compra_id ? html` <span class="insignia insignia-exito">Con compra</span>` : ''}
                  </td>
                  <td>${i.proveedor ?? '—'}</td>
                  <td class="num">
                    ${i.peso_total ? formatearKg(i.peso_total) : `${i.cantidad_items} ítems`}
                  </td>
                  <td class="num">${i.costo_total != null ? pesos(i.costo_total) : '—'}</td>
                  <td class="acciones-fila">
                    <button class="btn btn-chico" data-ver="${i.id}">${icono('eye')} Ver</button>
                  </td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>`,
    );
    $$('[data-ver]', cuerpo).forEach((b) =>
      b.addEventListener('click', async () => {
        const ing = await get(`/ingresos/${b.dataset.ver}`).catch(mostrarError);
        if (!ing) return;
        abrirModal({
          titulo: `Ingreso del ${fechaHora(ing.fecha)}`,
          iconoTitulo: 'truck',
          ancho: 'ancho',
          contenido: html`${ing.tipo === 'desposte' ? html`<p>${ing.descripcion} · Peso total ${formatearKg(ing.peso_total)} · Merma ${formatearKg(ing.merma)}</p>` : ''}
            <div class="tabla-envoltura">
              <table class="tabla">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th class="num">Cantidad</th>
                    <th class="num">Costo unitario</th>
                  </tr>
                </thead>
                <tbody>
                  ${ing.items.map(
                    (it) =>
                      html`<tr>
                        <td>${it.producto}</td>
                        <td class="num">${cantidad(it.cantidad, it.unidad)}</td>
                        <td class="num">${it.costo_unitario != null ? pesos(it.costo_unitario) : '—'}</td>
                      </tr>`,
                  )}
                </tbody>
              </table>
            </div>
            ${ing.notas ? html`<p><strong>Notas:</strong> ${ing.notas}</p>` : ''}`,
          pie: html`<button class="btn btn-primario" data-cerrar autofocus>Cerrar</button>`,
        });
      }),
    );
  }

  await cargar();
  render();
  return {};
}
