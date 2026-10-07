// Gastos del negocio: alquiler, luz, sueldos, impuestos, insumos…
import { del, get, post } from '../api.js';
import { estado, mediosActivos } from '../estado.js';
import { exportarExcel } from '../exportar.js';
import {
  $,
  $$,
  botonAyuda,
  confirmar,
  crudo,
  error,
  estadoVacio,
  exito,
  fecha,
  html,
  icono,
  mostrarError,
  parsearPesos,
  pesos,
  pintar,
  sumarDiasLocal,
} from '../ui.js';

export async function montar(contenedor) {
  let filtros = { desde: sumarDiasLocal(estado.hoy, -30), hasta: estado.hoy, categoria_id: '' };
  let gastos = [];

  async function cargar() {
    const q = new URLSearchParams({ desde: filtros.desde, hasta: filtros.hasta });
    if (filtros.categoria_id) q.set('categoria_id', filtros.categoria_id);
    gastos = await get(`/gastos?${q}`);
  }

  function render() {
    const categorias = estado.categoriasGasto.filter((c) => c.activo);
    const medios = mediosActivos();
    const total = gastos.reduce((s, g) => s + g.monto, 0);
    const porCategoria = Object.entries(
      gastos.reduce((acc, g) => ({ ...acc, [g.categoria]: (acc[g.categoria] ?? 0) + g.monto }), {}),
    ).sort((a, b) => b[1] - a[1]);
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('receipt')} Gastos</h1>
          <div class="acciones">
            <button class="btn" id="exportar">${icono('file-spreadsheet')} Exportar</button>
            ${botonAyuda('Anotá acá todo lo que gasta el negocio que no sea mercadería: alquiler, luz, sueldos, impuestos, bolsas, etc. Si lo pagás en efectivo con la caja abierta, sale de la caja. Las categorías se cambian en Configuración.')}
          </div>
        </div>
        <div class="tarjeta">
          <div class="tarjeta-titulo"><h2>Nuevo gasto</h2></div>
          ${
            categorias.length
              ? html`<form id="f-gasto" class="formulario" novalidate>
                  <div class="fila-campos">
                    <div class="campo">
                      <label for="g-cat">Categoría</label
                      ><select id="g-cat" class="entrada">
                        ${categorias.map((c) => html`<option value="${c.id}">${c.nombre}</option>`)}
                      </select>
                    </div>
                    <div class="campo">
                      <label for="g-monto">Monto *</label
                      ><input id="g-monto" class="entrada entrada-numero" inputmode="decimal" />
                    </div>
                    <div class="campo">
                      <label for="g-medio">Medio de pago</label
                      ><select id="g-medio" class="entrada">
                        ${medios.map((m) => html`<option value="${m.id}">${m.nombre}</option>`)}
                      </select>
                    </div>
                    <div class="campo">
                      <label for="g-fecha">Fecha</label
                      ><input
                        id="g-fecha"
                        type="date"
                        class="entrada"
                        value="${estado.hoy}"
                        max="${estado.hoy}"
                      />
                    </div>
                  </div>
                  <div class="fila-campos">
                    <div class="campo" style="grid-column: span 2">
                      <label for="g-nota">Nota</label
                      ><input id="g-nota" class="entrada" placeholder="Ej.: factura de luz de septiembre" />
                    </div>
                    <label class="casilla" id="g-caja-et"
                      ><input type="checkbox" id="g-caja" checked /> Sale de la caja abierta</label
                    >
                    <button class="btn btn-primario" type="submit">${icono('plus')} Agregar gasto</button>
                  </div>
                </form>`
              : html`<div class="aviso aviso-aviso">
                  ${icono('triangle-alert')}
                  <div>No hay categorías de gastos. Creá alguna en Configuración › Categorías.</div>
                </div>`
          }
        </div>
        <div class="tarjeta">
          <div class="barra-herramientas">
            <div class="campo">
              <label for="g-desde">Desde</label
              ><input id="g-desde" type="date" class="entrada" value="${filtros.desde}" />
            </div>
            <div class="campo">
              <label for="g-hasta">Hasta</label
              ><input id="g-hasta" type="date" class="entrada" value="${filtros.hasta}" />
            </div>
            <div class="campo">
              <label for="g-fcat">Categoría</label
              ><select id="g-fcat" class="entrada">
                <option value="">Todas</option>
                ${estado.categoriasGasto.map((c) => html`<option value="${c.id}" ${String(c.id) === filtros.categoria_id ? crudo('selected') : ''}>${c.nombre}</option>`)}
              </select>
            </div>
            <div class="kpi" style="margin-left: auto">
              <div class="kpi-etiqueta">Total del período</div>
              <div class="kpi-valor">${pesos(total)}</div>
            </div>
          </div>
          ${porCategoria.length ? html`<div class="chips" style="margin-bottom: 12px">${porCategoria.map(([c, t]) => html`<span class="chip" style="padding-right: 12px">${c}: <strong>${pesos(t)}</strong></span>`)}</div>` : ''}
          <div id="g-lista"></div>
        </div>`,
    );
    const lista = $('#g-lista', contenedor);
    if (!gastos.length) {
      pintar(
        lista,
        estadoVacio({
          icono: 'receipt',
          titulo: 'No hay gastos en este período',
          texto: 'Cargá el primero con el formulario de arriba.',
        }),
      );
    } else {
      pintar(
        lista,
        html`<div class="tabla-envoltura">
          <table class="tabla">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Categoría</th>
                <th>Nota</th>
                <th>Medio</th>
                <th class="num">Monto</th>
                <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              ${gastos.map(
                (g) =>
                  html`<tr>
                    <td>${fecha(g.fecha)}</td>
                    <td>${g.categoria}</td>
                    <td>${g.nota ?? ''}</td>
                    <td>
                      ${g.medio}${g.caja_movimiento_id ? html` <span class="insignia">De la caja</span>` : ''}
                    </td>
                    <td class="num">${pesos(g.monto)}</td>
                    <td class="acciones-fila">
                      <button
                        class="btn btn-fantasma btn-icono btn-chico"
                        data-borrar="${g.id}"
                        aria-label="Eliminar gasto"
                      >
                        ${icono('trash-2')}
                      </button>
                    </td>
                  </tr>`,
              )}
            </tbody>
          </table>
        </div>`,
      );
    }
    const form = $('#f-gasto', contenedor);
    if (form) {
      const medioSel = () => medios.find((m) => m.id === Number($('#g-medio', contenedor).value));
      const actualizarCaja = () =>
        ($('#g-caja-et', contenedor).hidden = !medioSel()?.es_efectivo || !estado.caja);
      $('#g-medio', contenedor).addEventListener('change', actualizarCaja);
      actualizarCaja();
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const monto = parsearPesos($('#g-monto', contenedor).value);
        if (!monto || monto <= 0) return error('Escribí el monto del gasto.');
        try {
          await post('/gastos', {
            categoria_id: Number($('#g-cat', contenedor).value),
            monto,
            medio_pago_id: medioSel().id,
            fecha: $('#g-fecha', contenedor).value || null,
            nota: $('#g-nota', contenedor).value.trim() || null,
            desde_caja: medioSel().es_efectivo && Boolean(estado.caja) && $('#g-caja', contenedor).checked,
          });
          exito('Gasto registrado.');
          await cargar();
          render();
          $('#g-monto', contenedor).focus();
        } catch (err) {
          mostrarError(err);
        }
      });
    }
    for (const [id, clave] of [
      ['#g-desde', 'desde'],
      ['#g-hasta', 'hasta'],
      ['#g-fcat', 'categoria_id'],
    ]) {
      $(id, contenedor).addEventListener('change', async (e) => {
        filtros[clave] = e.target.value;
        try {
          await cargar();
          render();
        } catch (err) {
          mostrarError(err);
        }
      });
    }
    $$('[data-borrar]', contenedor).forEach((b) =>
      b.addEventListener('click', async () => {
        if (
          !(await confirmar(
            'Se elimina el gasto. Si salió de la caja abierta, se devuelve a la caja. Necesita el PIN.',
            { titulo: 'Eliminar gasto', peligro: true, textoSi: 'Eliminar' },
          ))
        )
          return;
        try {
          await del(`/gastos/${b.dataset.borrar}`);
          exito('Gasto eliminado.');
          await cargar();
          render();
        } catch (err) {
          mostrarError(err);
        }
      }),
    );
    $('#exportar', contenedor).addEventListener('click', () =>
      exportarExcel(`gastos-${filtros.desde}-a-${filtros.hasta}.xlsx`, [
        {
          nombre: 'Gastos',
          filas: gastos.map((g) => ({
            fecha: g.fecha.slice(0, 10),
            categoria: g.categoria,
            nota: g.nota ?? '',
            medio: g.medio,
            monto: g.monto / 100,
          })),
        },
      ]).catch(mostrarError),
    );
  }

  await cargar();
  render();
  return {};
}
