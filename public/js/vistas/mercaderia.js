// Mercadería: lo que le traen los proveedores (media res, cajón de pollos…) y a qué precio, para calcular la ganancia.
import { del, get, post, tokenDuenio } from '../api.js';
import { estado } from '../estado.js';
import { exportarExcel } from '../exportar.js';
import {
  $,
  $$,
  abrirModal,
  botonAyuda,
  confirmar,
  crudo,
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

export async function montar(contenedor, { navegar } = {}) {
  let filtros = { desde: sumarDiasLocal(estado.hoy, -30), hasta: estado.hoy, proveedor_id: '' };
  let compras = [];
  let proveedores = [];
  let balance = null;

  async function cargar() {
    const q = new URLSearchParams({ desde: filtros.desde, hasta: filtros.hasta });
    if (filtros.proveedor_id) q.set('proveedor_id', filtros.proveedor_id);
    const rango = new URLSearchParams({ desde: filtros.desde, hasta: filtros.hasta });
    [compras, proveedores, balance] = await Promise.all([
      get(`/compras?${q}`),
      get('/proveedores'),
      // La ganancia solo se calcula y se muestra con el PIN del dueño: si no está ingresado, no se pide el balance.
      tokenDuenio() ? get(`/balance/rango?${rango}`).catch(() => null) : null,
    ]);
  }

  async function verGanancia() {
    try {
      const rango = new URLSearchParams({ desde: filtros.desde, hasta: filtros.hasta });
      balance = await get(`/balance/rango?${rango}`);
      render();
    } catch (e) {
      if (!e.cancelado) mostrarError(e);
    }
  }

  function render() {
    const total = compras.reduce((s, c) => s + c.total, 0);
    const t = balance?.totales ?? { ventas: 0, gastos: 0, compras: 0, resultado_neto: 0 };
    // Si se filtra por proveedor, el cálculo de ganancia sigue siendo el de todo el negocio.
    const ganancia = t.ventas - t.compras - t.gastos;
    const margen = t.ventas > 0 ? Math.round((ganancia * 1000) / t.ventas) / 10 : null;
    const porProveedor = Object.entries(
      compras.reduce((acc, c) => ({ ...acc, [c.proveedor]: (acc[c.proveedor] ?? 0) + c.total }), {}),
    ).sort((a, b) => b[1] - a[1]);
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('truck')} Mercadería</h1>
          <div class="acciones">
            <button class="btn btn-primario" id="nueva">${icono('plus')} Registrar mercadería</button>
            <button class="btn" id="exportar">${icono('file-spreadsheet')} Exportar</button>
            ${botonAyuda('Anotá lo que te trae cada proveedor (media res, cajón de pollos, etc.) y cuánto te cuesta. Con eso el sistema calcula la ganancia: lo que vendiste menos lo que compraste de mercadería y los gastos. La merma y el despiece los llevás vos: acá solo va lo que pagás.')}
          </div>
        </div>
        ${
          !balance
            ? html`<div class="tarjeta" style="margin-bottom: 16px">
                <p class="descripcion">
                  ${icono('lock')} Las ventas, los gastos y la ganancia están protegidos con el PIN del dueño.
                </p>
                <button class="btn" id="ver-ganancia">${icono('lock-open')} Ver ganancia (PIN)</button>
              </div>`
            : html`<div class="grilla grilla-4" style="margin-bottom: 16px">
                  <div class="kpi">
                    <div class="kpi-etiqueta">${icono('shopping-cart')} Ingresos por ventas</div>
                    <div class="kpi-valor">${pesos(t.ventas)}</div>
                  </div>
                  <div class="kpi">
                    <div class="kpi-etiqueta">${icono('truck')} Mercadería comprada</div>
                    <div class="kpi-valor">${pesos(t.compras)}</div>
                  </div>
                  <div class="kpi">
                    <div class="kpi-etiqueta">${icono('receipt')} Gastos generales</div>
                    <div class="kpi-valor">${pesos(t.gastos)}</div>
                  </div>
                  <div class="kpi">
                    <div class="kpi-etiqueta">${icono('piggy-bank')} Ganancia estimada</div>
                    <div class="kpi-valor ${ganancia < 0 ? 'baja' : 'sube'}">${pesos(ganancia)}</div>
                    ${margen != null ? html`<div class="kpi-pie">${String(margen).replace('.', ',')}% de lo vendido</div>` : ''}
                  </div>
                </div>
                <p class="descripcion" style="margin-top: -4px">
                  Ganancia = ventas − mercadería comprada − gastos generales, del período elegido abajo. Los
                  sueldos y demás gastos se cargan en <a href="#/gastos">Gastos</a>.
                </p>`
        }
        <div class="tarjeta">
          <div class="barra-herramientas">
            <div class="campo">
              <label for="m-desde">Desde</label
              ><input id="m-desde" type="date" class="entrada" value="${filtros.desde}" />
            </div>
            <div class="campo">
              <label for="m-hasta">Hasta</label
              ><input id="m-hasta" type="date" class="entrada" value="${filtros.hasta}" />
            </div>
            <div class="campo">
              <label for="m-fprov">Proveedor</label
              ><select id="m-fprov" class="entrada">
                <option value="">Todos</option>
                ${proveedores.map((p) => html`<option value="${p.id}" ${String(p.id) === String(filtros.proveedor_id) ? crudo('selected') : ''}>${p.razon_social}</option>`)}
              </select>
            </div>
            <div class="kpi" style="margin-left: auto">
              <div class="kpi-etiqueta">Comprado en la lista</div>
              <div class="kpi-valor">${pesos(total)}</div>
            </div>
          </div>
          ${porProveedor.length > 1 ? html`<div class="chips" style="margin-bottom: 12px">${porProveedor.map(([n, v]) => html`<span class="chip" style="padding-right: 12px">${n}: <strong>${pesos(v)}</strong></span>`)}</div>` : ''}
          <div id="m-lista"></div>
        </div>`,
    );
    const lista = $('#m-lista', contenedor);
    if (!compras.length) {
      pintar(
        lista,
        estadoVacio({
          icono: 'truck',
          titulo: 'No hay mercadería registrada en este período',
          texto: 'Tocá "Registrar mercadería" para anotar lo que te trajo un proveedor.',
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
                <th>Proveedor</th>
                <th>Producto</th>
                <th class="num">Precio</th>
                <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              ${compras.map(
                (c) =>
                  html`<tr>
                    <td>${fecha(c.fecha)}</td>
                    <td>${c.proveedor}</td>
                    <td>${c.detalle ?? '—'}</td>
                    <td class="num">${pesos(c.total)}</td>
                    <td class="acciones-fila">
                      <button
                        class="btn btn-fantasma btn-icono btn-chico"
                        data-borrar="${c.id}"
                        aria-label="Eliminar"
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
    $('#nueva', contenedor).addEventListener('click', registrar);
    $('#ver-ganancia', contenedor)?.addEventListener('click', verGanancia);
    for (const [id, clave] of [
      ['#m-desde', 'desde'],
      ['#m-hasta', 'hasta'],
      ['#m-fprov', 'proveedor_id'],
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
          !(await confirmar('Se elimina este registro de mercadería. Necesita el PIN.', {
            titulo: 'Eliminar mercadería',
            peligro: true,
            textoSi: 'Eliminar',
          }))
        )
          return;
        try {
          await del(`/compras/${b.dataset.borrar}`);
          exito('Registro eliminado.');
          await cargar();
          render();
        } catch (err) {
          mostrarError(err);
        }
      }),
    );
    $('#exportar', contenedor).addEventListener('click', () =>
      exportarExcel(`mercaderia-${filtros.desde}-a-${filtros.hasta}.xlsx`, [
        {
          nombre: 'Mercadería',
          filas: compras.map((c) => ({
            fecha: c.fecha.slice(0, 10),
            proveedor: c.proveedor,
            producto: c.detalle ?? '',
            precio: c.total / 100,
          })),
        },
      ]).catch(mostrarError),
    );
  }

  async function registrar() {
    const activos = proveedores.filter((p) => p.activo);
    if (!activos.length) {
      exito('Primero cargá un proveedor en la pantalla Proveedores.');
      navegar?.('proveedores');
      return;
    }
    const usados = [...new Set(compras.map((c) => c.detalle).filter(Boolean))].slice(0, 30);
    const m = abrirModal({
      titulo: 'Registrar mercadería',
      iconoTitulo: 'truck',
      etiqueta: 'mercaderia',
      contenido: html`<datalist id="m-productos">
          ${usados.map((d) => html`<option value="${d}"></option>`)}
        </datalist>
        <form class="formulario" novalidate>
          <div class="campo">
            <label for="mc-proveedor">Proveedor *</label
            ><select id="mc-proveedor" class="entrada">
              ${activos.map((p) => html`<option value="${p.id}">${p.razon_social}</option>`)}
            </select>
          </div>
          <div class="campo">
            <label for="mc-producto">Producto *</label
            ><input
              id="mc-producto"
              class="entrada"
              list="m-productos"
              placeholder="Ej.: Media res, 5 cajones de pollo"
              autofocus
            />
          </div>
          <div class="fila-campos">
            <div class="campo">
              <label for="mc-total">Precio total *</label
              ><input id="mc-total" class="entrada entrada-numero" inputmode="decimal" placeholder="$" />
            </div>
            <div class="campo">
              <label for="mc-fecha">Fecha</label
              ><input id="mc-fecha" type="date" class="entrada" value="${estado.hoy}" max="${estado.hoy}" />
            </div>
          </div>
          <p id="mc-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
        </form>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('check')} Guardar</button>`,
    });
    const d = m.dialogo;
    const falla = (t) => ($('#mc-error', d).textContent = t);
    const guardar = async () => {
      const producto = $('#mc-producto', d).value.trim();
      const total = parsearPesos($('#mc-total', d).value);
      if (!producto) return falla('Escribí qué producto es.');
      if (!total || total <= 0) return falla('Escribí el precio total.');
      try {
        await post('/compras', {
          proveedor_id: Number($('#mc-proveedor', d).value),
          fecha: $('#mc-fecha', d).value || null,
          total,
          detalle: producto,
        });
        m.cerrar(true);
      } catch (e) {
        falla(e.message);
      }
    };
    $('[data-aceptar]', d).addEventListener('click', guardar);
    $('form', d).addEventListener('submit', (e) => {
      e.preventDefault();
      guardar();
    });
    if (await m.resultado) {
      exito('Mercadería registrada.');
      await cargar();
      render();
    }
  }

  await cargar();
  render();
  return {};
}
