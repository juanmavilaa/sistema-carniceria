// Stock: existencias, alertas, historial de movimientos, ajustes y mermas (con PIN).
import { get, post } from '../api.js';
import { estado } from '../estado.js';
import { exportarExcel } from '../exportar.js';
import {
  $,
  $$,
  abrirModal,
  botonAyuda,
  cantidad,
  crudo,
  estadoVacio,
  exito,
  fechaHora,
  html,
  icono,
  kgEditable,
  mostrarError,
  parsearKg,
  pesos,
  pintar,
} from '../ui.js';

const TIPOS = {
  venta: 'Venta',
  ingreso: 'Ingreso',
  ajuste: 'Ajuste',
  merma: 'Merma',
  anulacion: 'Anulación',
};

export async function montar(contenedor) {
  let lista = [];
  let filtros = { texto: '', categoria_id: '', alertas: false };

  async function cargar() {
    lista = await get('/stock');
  }

  const visibles = () => {
    const t = filtros.texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return lista.filter(
      (p) =>
        (!filtros.alertas || p.bajo) &&
        (!filtros.categoria_id || String(p.categoria_id) === filtros.categoria_id) &&
        (!t || p.nombre_busqueda.includes(t)),
    );
  };

  function render() {
    const bajos = lista.filter((p) => p.bajo && !p.negativo).length;
    const negativos = lista.filter((p) => p.negativo).length;
    const valorizado = lista.reduce(
      (s, p) =>
        s +
        (p.costo && p.stock_actual > 0
          ? p.unidad === 'kg'
            ? Math.round((p.costo * p.stock_actual) / 1000)
            : p.costo * p.stock_actual
          : 0),
      0,
    );
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('boxes')} Stock</h1>
          <div class="acciones">
            <button class="btn" id="exportar">${icono('file-spreadsheet')} Exportar</button>
            ${botonAyuda('El stock baja solo con cada venta y sube con cada ingreso de mercadería. Si contaste y no coincide, usá "Ajustar". Si algo se tiró o se echó a perder, usá "Merma". Las dos cosas piden el PIN del dueño. El stock puede quedar negativo para no frenar una venta: revisalo acá.')}
          </div>
        </div>
        <div class="grilla grilla-4" style="margin-bottom: 16px">
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('package')} Productos activos</div>
            <div class="kpi-valor">${lista.length}</div>
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('triangle-alert')} Stock bajo</div>
            <div class="kpi-valor" style="color: var(--aviso)">${bajos}</div>
            <div class="kpi-pie">Por debajo del mínimo</div>
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('circle-alert')} Stock negativo</div>
            <div class="kpi-valor" style="color: var(--peligro)">${negativos}</div>
            <div class="kpi-pie">Vendidos sin stock cargado</div>
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('wallet')} Valor al costo</div>
            <div class="kpi-valor">${pesos(valorizado)}</div>
            <div class="kpi-pie">Solo productos con costo</div>
          </div>
        </div>
        ${
          negativos
            ? html`<div class="aviso aviso-peligro">
                ${icono('circle-alert')}
                <div>
                  Hay ${negativos} productos con stock negativo. Probablemente falta cargar un ingreso de
                  mercadería o hacer un ajuste.
                </div>
              </div>`
            : ''
        }
        <div class="barra-herramientas">
          <div class="buscador">
            ${icono('search')}<label for="s-texto" class="oculto-visual">Buscar</label
            ><input id="s-texto" class="entrada" placeholder="Buscar producto…" value="${filtros.texto}" />
          </div>
          <div class="campo">
            <label for="s-cat">Categoría</label
            ><select id="s-cat" class="entrada">
              <option value="">Todas</option>
              ${estado.categoriasProducto.map((c) => html`<option value="${c.id}" ${String(c.id) === filtros.categoria_id ? crudo('selected') : ''}>${c.nombre}</option>`)}
            </select>
          </div>
          <label class="casilla"
            ><input type="checkbox" id="s-alertas" ${filtros.alertas ? crudo('checked') : ''} /> Solo con
            alerta</label
          >
        </div>
        <div id="s-lista"></div>`,
    );
    $('#s-texto', contenedor).addEventListener('input', (e) => {
      filtros.texto = e.target.value;
      renderLista();
    });
    $('#s-cat', contenedor).addEventListener('change', (e) => {
      filtros.categoria_id = e.target.value;
      renderLista();
    });
    $('#s-alertas', contenedor).addEventListener('change', (e) => {
      filtros.alertas = e.target.checked;
      renderLista();
    });
    $('#exportar', contenedor).addEventListener('click', () =>
      exportarExcel(`stock-${estado.hoy}.xlsx`, [
        {
          nombre: 'Stock',
          filas: lista.map((p) => ({
            producto: p.nombre,
            categoria: p.categoria ?? '',
            unidad: p.unidad,
            stock: p.unidad === 'kg' ? p.stock_actual / 1000 : p.stock_actual,
            minimo: p.unidad === 'kg' ? p.stock_minimo / 1000 : p.stock_minimo,
            estado: p.negativo ? 'Negativo' : p.bajo ? 'Bajo' : 'OK',
          })),
        },
      ]).catch(mostrarError),
    );
    renderLista();
  }

  function renderLista() {
    const cont = $('#s-lista', contenedor);
    const filas = visibles();
    if (!lista.length) {
      pintar(
        cont,
        estadoVacio({
          icono: 'boxes',
          titulo: 'No hay productos',
          texto: 'Cargá productos en la pantalla Productos para controlar su stock.',
        }),
      );
      return;
    }
    if (!filas.length) {
      pintar(
        cont,
        estadoVacio({
          icono: 'circle-check',
          titulo: 'Nada para mostrar',
          texto: filtros.alertas
            ? 'No hay productos con alertas de stock. ¡Bien!'
            : 'Ningún producto coincide con la búsqueda.',
        }),
      );
      return;
    }
    pintar(
      cont,
      html`<div class="tabla-envoltura" style="max-height: calc(100vh - 330px)">
        <table class="tabla">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Categoría</th>
              <th class="num">Stock</th>
              <th class="num">Mínimo</th>
              <th>Estado</th>
              <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            ${filas.map(
              (p) =>
                html`<tr>
                  <td><strong>${p.nombre}</strong></td>
                  <td>${p.categoria ?? '—'}</td>
                  <td class="num"><strong>${cantidad(p.stock_actual, p.unidad)}</strong></td>
                  <td class="num">${cantidad(p.stock_minimo, p.unidad)}</td>
                  <td>
                    ${p.negativo ? html`<span class="insignia insignia-peligro">Negativo</span>` : p.bajo ? html`<span class="insignia insignia-aviso">Bajo</span>` : html`<span class="insignia insignia-exito">OK</span>`}
                  </td>
                  <td class="acciones-fila">
                    <button class="btn btn-chico" data-mov="${p.id}">${icono('history')} Movimientos</button>
                    <button class="btn btn-chico" data-ajuste="${p.id}">${icono('pencil')} Ajustar</button>
                    <button class="btn btn-chico" data-merma="${p.id}">${icono('trash-2')} Merma</button>
                  </td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>`,
    );
    $$('[data-mov]', cont).forEach((b) =>
      b.addEventListener('click', () => movimientos(Number(b.dataset.mov))),
    );
    $$('[data-ajuste]', cont).forEach((b) =>
      b.addEventListener('click', () => ajustar(Number(b.dataset.ajuste), 'ajuste')),
    );
    $$('[data-merma]', cont).forEach((b) =>
      b.addEventListener('click', () => ajustar(Number(b.dataset.merma), 'merma')),
    );
  }

  async function movimientos(id) {
    const r = await get(`/stock/${id}/movimientos`).catch(mostrarError);
    if (!r) return;
    const p = r.producto;
    abrirModal({
      titulo: `Movimientos · ${p.nombre}`,
      iconoTitulo: 'history',
      ancho: 'muy-ancho',
      contenido: html`<div class="total-linea" style="font-size: 1.1rem">
          <span>Stock actual</span><strong>${cantidad(p.stock_actual, p.unidad)}</strong>
        </div>
        ${
          r.movimientos.length
            ? html`<div class="tabla-envoltura" style="max-height: 420px">
                <table class="tabla">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Tipo</th>
                      <th>Detalle</th>
                      <th class="num">Cantidad</th>
                      <th class="num">Stock resultante</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${r.movimientos.map(
                      (mv) =>
                        html`<tr>
                          <td>${fechaHora(mv.fecha)}</td>
                          <td>
                            <span class="insignia ${mv.cantidad < 0 ? 'insignia-aviso' : 'insignia-exito'}"
                              >${TIPOS[mv.tipo]}</span
                            >
                          </td>
                          <td>
                            ${mv.motivo ?? (mv.referencia_tipo === 'venta' ? `Venta N° ${mv.referencia_id}` : '')}
                          </td>
                          <td class="num">${mv.cantidad > 0 ? '+' : ''}${cantidad(mv.cantidad, p.unidad)}</td>
                          <td class="num">${cantidad(mv.stock_resultante, p.unidad)}</td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>`
            : estadoVacio({
                icono: 'history',
                titulo: 'Sin movimientos',
                texto: 'Este producto todavía no tuvo movimientos de stock.',
              })
        }`,
      pie: html`<button class="btn btn-primario" data-cerrar autofocus>Cerrar</button>`,
    });
  }

  async function ajustar(id, tipo) {
    const p = lista.find((x) => x.id === id);
    const esKg = p.unidad === 'kg';
    const m = abrirModal({
      titulo: `${tipo === 'merma' ? 'Registrar merma' : 'Ajustar stock'} · ${p.nombre}`,
      iconoTitulo: tipo === 'merma' ? 'trash-2' : 'pencil',
      etiqueta: 'ajuste',
      contenido: html`<form class="formulario" novalidate>
        <div class="total-linea">
          <span>Stock en el sistema</span><strong>${cantidad(p.stock_actual, p.unidad)}</strong>
        </div>
        <div class="campo">
          <label for="aj-valor"
            >${tipo === 'merma' ? `Cantidad perdida (${esKg ? 'kg' : 'unidades'})` : `Stock real contado (${esKg ? 'kg' : 'unidades'})`}</label
          >
          <input
            id="aj-valor"
            class="entrada entrada-gigante"
            inputmode="decimal"
            autocomplete="off"
            autofocus
            value="${tipo === 'ajuste' ? (esKg ? kgEditable(Math.max(p.stock_actual, 0)) : Math.max(p.stock_actual, 0)) : ''}"
          />
        </div>
        <div class="campo">
          <label for="aj-motivo">Motivo *</label
          ><input
            id="aj-motivo"
            class="entrada"
            placeholder="${tipo === 'merma' ? 'Ej.: se echó a perder' : 'Ej.: conteo semanal'}"
          />
        </div>
        <p class="ayuda-campo">${icono('lock')} Necesita el PIN del dueño.</p>
        <p id="aj-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
        <button type="submit" hidden></button>
      </form>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('check')} Guardar</button>`,
    });
    const d = m.dialogo;
    $('#aj-valor', d).select();
    const guardar = async (e) => {
      e?.preventDefault();
      const texto = $('#aj-valor', d).value.trim();
      const valor = esKg ? parsearKg(texto) : Number(texto);
      const motivo = $('#aj-motivo', d).value.trim();
      if (valor == null || !Number.isInteger(valor) || (tipo === 'merma' && valor <= 0) || valor < 0)
        return ($('#aj-error', d).textContent = 'La cantidad no es válida.');
      if (!motivo) return ($('#aj-error', d).textContent = 'Escribí el motivo.');
      try {
        const r = await post(
          `/stock/${id}/ajuste`,
          tipo === 'merma' ? { tipo, cantidad: valor, motivo } : { tipo, stock_real: valor, motivo },
        );
        m.cerrar(r);
      } catch (err) {
        if (!err.cancelado) $('#aj-error', d).textContent = err.message;
      }
    };
    $('form', d).addEventListener('submit', guardar);
    $('[data-aceptar]', d).addEventListener('click', guardar);
    const r = await m.resultado;
    if (r) {
      exito(`Stock de ${p.nombre}: ${cantidad(r.stock_actual, p.unidad)}.`);
      await cargar();
      render();
    }
  }

  await cargar();
  render();
  return {};
}
