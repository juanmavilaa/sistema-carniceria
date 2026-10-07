// Proveedores: datos, compras, pagos (totales o parciales), cuenta corriente y deudas.
import { del, get, post, put } from '../api.js';
import { estado, mediosActivos } from '../estado.js';
import { exportarExcel } from '../exportar.js';
import {
  $,
  $$,
  abrirModal,
  botonAyuda,
  confirmar,
  crudo,
  cuit,
  estadoVacio,
  exito,
  fecha,
  html,
  icono,
  mostrarError,
  parsearPesos,
  pesos,
  pesosEditable,
  pintar,
} from '../ui.js';

export async function montar(contenedor) {
  let pestania = 'proveedores';
  let proveedores = [];

  async function cargar() {
    proveedores = await get('/proveedores');
  }

  function render() {
    const deuda = proveedores.reduce((s, p) => s + Math.max(p.saldo, 0), 0);
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('handshake')} Proveedores</h1>
          <div class="acciones">
            <button class="btn btn-primario" id="nuevo">${icono('plus')} Nuevo proveedor</button>
            <button class="btn" id="compra">${icono('file-text')} Registrar compra</button>
            <button class="btn" id="pago">${icono('hand-coins')} Registrar pago</button>
            ${botonAyuda('Registrá las compras (facturas o remitos) y los pagos a cada proveedor. El sistema calcula cuánto le debés a cada uno. Si pagás en efectivo desde la caja abierta, el pago sale de la caja automáticamente.')}
          </div>
        </div>
        <div class="grilla grilla-3" style="margin-bottom: 16px">
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('users')} Proveedores</div>
            <div class="kpi-valor">${proveedores.length}</div>
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('wallet')} Deuda total</div>
            <div class="kpi-valor" style="color: ${deuda ? 'var(--peligro)' : 'inherit'}">
              ${pesos(deuda)}
            </div>
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('triangle-alert')} Con deuda</div>
            <div class="kpi-valor">${proveedores.filter((p) => p.saldo > 0).length}</div>
          </div>
        </div>
        <div class="pestanias" role="tablist">
          ${[
            ['proveedores', 'Proveedores', 'users'],
            ['compras', 'Compras', 'file-text'],
            ['pagos', 'Pagos', 'hand-coins'],
            ['deudas', 'Deudas', 'triangle-alert'],
          ].map(
            ([id, t, ic]) =>
              html`<button role="tab" data-p="${id}" aria-selected="${pestania === id ? 'true' : 'false'}">
                ${icono(ic)} ${t}
              </button>`,
          )}
        </div>
        <div id="pv-cuerpo"></div>`,
    );
    $$('[data-p]', contenedor).forEach((b) =>
      b.addEventListener('click', () => {
        pestania = b.dataset.p;
        render();
      }),
    );
    $('#nuevo', contenedor).addEventListener('click', () => editar(null));
    $('#compra', contenedor).addEventListener('click', () => nuevaCompra());
    $('#pago', contenedor).addEventListener('click', () => nuevoPago());
    const cuerpo = $('#pv-cuerpo', contenedor);
    ({ proveedores: renderLista, compras: renderCompras, pagos: renderPagos, deudas: renderDeudas })[
      pestania
    ](cuerpo);
  }

  function renderLista(cuerpo) {
    if (!proveedores.length) {
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'users',
          titulo: 'Todavía no hay proveedores',
          texto: 'Cargá a quién le comprás la mercadería para llevar las cuentas.',
          accion: 'Cargar proveedor',
        }),
      );
      $('[data-accion-vacio]', cuerpo).addEventListener('click', () => editar(null));
      return;
    }
    pintar(
      cuerpo,
      html`<div class="tabla-envoltura">
        <table class="tabla">
          <thead>
            <tr>
              <th>Razón social</th>
              <th>CUIT</th>
              <th>Teléfono</th>
              <th>Rubro</th>
              <th class="num">Saldo</th>
              <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            ${proveedores.map(
              (p) =>
                html`<tr class="${p.activo ? '' : 'inactivo'}">
                  <td><strong>${p.razon_social}</strong></td>
                  <td>${p.cuit ? cuit(p.cuit) : '—'}</td>
                  <td>${p.telefono ?? '—'}</td>
                  <td>${p.rubro ?? '—'}</td>
                  <td class="num">
                    ${p.saldo > 0 ? html`<span class="insignia insignia-peligro">${pesos(p.saldo)}</span>` : pesos(p.saldo)}
                  </td>
                  <td class="acciones-fila">
                    <button class="btn btn-chico" data-cc="${p.id}">${icono('list')} Cuenta corriente</button>
                    <button
                      class="btn btn-chico"
                      data-pagar="${p.id}"
                      ${p.saldo > 0 ? '' : crudo('disabled')}
                    >
                      ${icono('hand-coins')} Pagar
                    </button>
                    <button
                      class="btn btn-fantasma btn-icono btn-chico"
                      data-editar="${p.id}"
                      aria-label="Editar ${p.razon_social}"
                    >
                      ${icono('pencil')}
                    </button>
                  </td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>`,
    );
    $$('[data-editar]', cuerpo).forEach((b) =>
      b.addEventListener('click', () => editar(proveedores.find((p) => p.id === Number(b.dataset.editar)))),
    );
    $$('[data-cc]', cuerpo).forEach((b) =>
      b.addEventListener('click', () => cuentaCorriente(Number(b.dataset.cc))),
    );
    $$('[data-pagar]', cuerpo).forEach((b) =>
      b.addEventListener('click', () => nuevoPago(Number(b.dataset.pagar))),
    );
  }

  async function renderCompras(cuerpo) {
    const compras = await get('/compras');
    if (!compras.length) {
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'file-text',
          titulo: 'Todavía no hay compras',
          texto: 'Registrá las facturas o remitos de tus proveedores.',
          accion: 'Registrar compra',
        }),
      );
      $('[data-accion-vacio]', cuerpo).addEventListener('click', () => nuevaCompra());
      return;
    }
    pintar(
      cuerpo,
      html`<div class="tabla-envoltura">
        <table class="tabla">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Proveedor</th>
              <th>Comprobante</th>
              <th>Detalle</th>
              <th class="num">Total</th>
              <th class="num">Falta pagar</th>
              <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            ${compras.map(
              (c) =>
                html`<tr>
                  <td>${fecha(c.fecha)}</td>
                  <td>${c.proveedor}</td>
                  <td>${c.numero_comprobante ?? '—'}</td>
                  <td>${c.detalle ?? (c.ingreso_id ? 'Ingreso de mercadería' : '')}</td>
                  <td class="num">${pesos(c.total)}</td>
                  <td class="num">
                    ${c.saldo > 0 ? html`<span class="insignia insignia-aviso">${pesos(c.saldo)}</span>` : html`<span class="insignia insignia-exito">Pagada</span>`}
                  </td>
                  <td class="acciones-fila">
                    ${c.saldo > 0 ? html`<button class="btn btn-chico" data-pagar-compra="${c.id}" data-prov="${c.proveedor_id}" data-saldo="${c.saldo}">${icono('hand-coins')} Pagar</button>` : ''}
                    <button
                      class="btn btn-fantasma btn-icono btn-chico"
                      data-borrar="${c.id}"
                      aria-label="Eliminar compra"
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
    $$('[data-pagar-compra]', cuerpo).forEach((b) =>
      b.addEventListener('click', () =>
        nuevoPago(Number(b.dataset.prov), {
          compra_id: Number(b.dataset.pagarCompra),
          saldo: Number(b.dataset.saldo),
        }),
      ),
    );
    $$('[data-borrar]', cuerpo).forEach((b) =>
      b.addEventListener('click', async () => {
        if (
          !(await confirmar('Se elimina la compra. Necesita el PIN del dueño.', {
            titulo: 'Eliminar compra',
            peligro: true,
            textoSi: 'Eliminar',
          }))
        )
          return;
        try {
          await del(`/compras/${b.dataset.borrar}`);
          exito('Compra eliminada.');
          await cargar();
          render();
        } catch (e) {
          mostrarError(e);
        }
      }),
    );
  }

  async function renderPagos(cuerpo) {
    const pagos = await get('/pagos-proveedores');
    if (!pagos.length) {
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'hand-coins',
          titulo: 'Todavía no hay pagos',
          texto: 'Cuando le pagues a un proveedor, registralo para descontarlo de la deuda.',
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
              <th>Proveedor</th>
              <th>Medio</th>
              <th>Compra</th>
              <th>Notas</th>
              <th class="num">Monto</th>
              <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            ${pagos.map(
              (p) =>
                html`<tr>
                  <td>${fecha(p.fecha)}</td>
                  <td>${p.proveedor}</td>
                  <td>
                    ${p.medio}${p.caja_movimiento_id ? html` <span class="insignia">De la caja</span>` : ''}
                  </td>
                  <td>${p.numero_comprobante ?? '—'}</td>
                  <td>${p.notas ?? ''}</td>
                  <td class="num">${pesos(p.monto)}</td>
                  <td class="acciones-fila">
                    <button
                      class="btn btn-fantasma btn-icono btn-chico"
                      data-borrar="${p.id}"
                      aria-label="Eliminar pago"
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
    $$('[data-borrar]', cuerpo).forEach((b) =>
      b.addEventListener('click', async () => {
        if (
          !(await confirmar(
            'Se elimina el pago y vuelve a sumarse a la deuda. Si salió de la caja abierta, se devuelve a la caja. Necesita el PIN.',
            { titulo: 'Eliminar pago', peligro: true, textoSi: 'Eliminar' },
          ))
        )
          return;
        try {
          await del(`/pagos-proveedores/${b.dataset.borrar}`);
          exito('Pago eliminado.');
          await cargar();
          render();
        } catch (e) {
          mostrarError(e);
        }
      }),
    );
  }

  async function renderDeudas(cuerpo) {
    const d = await get('/proveedores/deudas');
    if (!d.proveedores.length) {
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'circle-check',
          titulo: 'No le debés nada a ningún proveedor',
          texto: '¡Cuentas al día!',
        }),
      );
      return;
    }
    pintar(
      cuerpo,
      html`<div class="barra-herramientas">
          <button class="btn" id="exp-deudas">${icono('file-spreadsheet')} Exportar</button>
        </div>
        <div class="tabla-envoltura">
          <table class="tabla">
            <thead>
              <tr>
                <th>Proveedor</th>
                <th>Compra</th>
                <th>Fecha</th>
                <th class="num">Total</th>
                <th class="num">Falta pagar</th>
              </tr>
            </thead>
            <tbody>
              ${d.compras_pendientes.map(
                (c) =>
                  html`<tr>
                    <td>${c.proveedor}</td>
                    <td>${c.numero_comprobante ?? '—'}</td>
                    <td>${fecha(c.fecha)}</td>
                    <td class="num">${pesos(c.total)}</td>
                    <td class="num"><strong>${pesos(c.saldo)}</strong></td>
                  </tr>`,
              )}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="4">Deuda total</td>
                <td class="num">${pesos(d.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>`,
    );
    $('#exp-deudas', cuerpo).addEventListener('click', () =>
      exportarExcel(`deudas-proveedores-${estado.hoy}.xlsx`, [
        {
          nombre: 'Por proveedor',
          filas: d.proveedores.map((p) => ({
            proveedor: p.razon_social,
            cuit: p.cuit ?? '',
            saldo: p.saldo / 100,
          })),
        },
        {
          nombre: 'Compras pendientes',
          filas: d.compras_pendientes.map((c) => ({
            proveedor: c.proveedor,
            comprobante: c.numero_comprobante ?? '',
            fecha: c.fecha.slice(0, 10),
            total: c.total / 100,
            falta_pagar: c.saldo / 100,
          })),
        },
      ]).catch(mostrarError),
    );
  }

  // ------------------------------------------------------------------ Formularios

  async function editar(p) {
    const m = abrirModal({
      titulo: p ? `Editar ${p.razon_social}` : 'Nuevo proveedor',
      iconoTitulo: 'handshake',
      etiqueta: 'proveedor',
      contenido: html`<form class="formulario" novalidate>
        <div class="campo">
          <label for="pv-razon">Razón social o nombre *</label
          ><input id="pv-razon" class="entrada" value="${p?.razon_social ?? ''}" autofocus />
        </div>
        <div class="fila-campos">
          <div class="campo">
            <label for="pv-cuit">CUIT</label
            ><input id="pv-cuit" class="entrada" value="${p?.cuit ?? ''}" inputmode="numeric" />
          </div>
          <div class="campo">
            <label for="pv-tel">Teléfono</label
            ><input id="pv-tel" class="entrada" value="${p?.telefono ?? ''}" />
          </div>
          <div class="campo">
            <label for="pv-rubro">Rubro</label
            ><input id="pv-rubro" class="entrada" value="${p?.rubro ?? ''}" placeholder="Vacuno, pollo…" />
          </div>
        </div>
        <div class="campo">
          <label for="pv-notas">Notas</label
          ><textarea id="pv-notas" class="entrada">${p?.notas ?? ''}</textarea>
        </div>
        ${p ? html`<label class="casilla"><input type="checkbox" id="pv-activo" ${p.activo ? crudo('checked') : ''} /> Activo</label>` : ''}
        <p id="pv-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
        <button type="submit" hidden></button>
      </form>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('save')} Guardar</button>`,
    });
    const d = m.dialogo;
    const guardar = async (e) => {
      e?.preventDefault();
      const datos = {
        razon_social: $('#pv-razon', d).value.trim(),
        cuit: $('#pv-cuit', d).value.trim() || null,
        telefono: $('#pv-tel', d).value.trim() || null,
        rubro: $('#pv-rubro', d).value.trim() || null,
        notas: $('#pv-notas', d).value.trim() || null,
      };
      if (p) datos.activo = $('#pv-activo', d).checked;
      try {
        if (p) await put(`/proveedores/${p.id}`, datos);
        else await post('/proveedores', datos);
        m.cerrar(true);
      } catch (err) {
        $('#pv-error', d).textContent = err.message;
      }
    };
    $('form', d).addEventListener('submit', guardar);
    $('[data-aceptar]', d).addEventListener('click', guardar);
    if (await m.resultado) {
      exito('Proveedor guardado.');
      await cargar();
      render();
    }
  }

  const selectorProveedor = (id, sel) =>
    html`<select id="${id}" class="entrada">
      ${proveedores.filter((p) => p.activo || p.id === sel).map((p) => html`<option value="${p.id}" ${p.id === sel ? crudo('selected') : ''}>${p.razon_social}${p.saldo > 0 ? ` (debe ${pesos(p.saldo)})` : ''}</option>`)}
    </select>`;

  async function nuevaCompra() {
    if (!proveedores.length) return editar(null);
    const ingresos = (await get('/ingresos').catch(() => [])).filter((i) => !i.compra_id);
    const m = abrirModal({
      titulo: 'Registrar compra',
      iconoTitulo: 'file-text',
      etiqueta: 'compra',
      contenido: html`<form class="formulario" novalidate>
        <div class="campo"><label for="c-prov">Proveedor</label>${selectorProveedor('c-prov', null)}</div>
        <div class="fila-campos">
          <div class="campo">
            <label for="c-fecha">Fecha</label
            ><input id="c-fecha" type="date" class="entrada" value="${estado.hoy}" max="${estado.hoy}" />
          </div>
          <div class="campo">
            <label for="c-nro">N° de factura o remito</label><input id="c-nro" class="entrada" />
          </div>
          <div class="campo">
            <label for="c-total">Total *</label
            ><input id="c-total" class="entrada entrada-numero" inputmode="decimal" autofocus />
          </div>
        </div>
        <div class="campo">
          <label for="c-detalle">Detalle (opcional)</label
          ><textarea
            id="c-detalle"
            class="entrada"
            placeholder="Ej.: 2 medias reses, 1 cajón de pollo"
          ></textarea>
        </div>
        <div class="campo">
          <label for="c-ingreso">Vincular a un ingreso de mercadería (opcional)</label>
          <select id="c-ingreso" class="entrada">
            <option value="">Ninguno</option>
            ${ingresos.map(
              (i) =>
                html`<option value="${i.id}" data-costo="${i.costo_total ?? ''}">
                  ${fecha(i.fecha)} ·
                  ${i.descripcion}${i.proveedor ? ` · ${i.proveedor}` : ''}${
                    i.costo_total != null ? ` · ${pesos(i.costo_total)}` : ''
                  }
                </option>`,
            )}
          </select>
        </div>
        <p class="ayuda-campo">
          Para que suba el stock, cargá la mercadería en la pantalla Mercadería (ahí también podés registrar
          la compra en el mismo paso).
        </p>
        <p id="c-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
        <button type="submit" hidden></button>
      </form>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('save')} Guardar compra</button>`,
    });
    const d = m.dialogo;
    $('#c-ingreso', d).addEventListener('change', (e) => {
      const costo = e.target.selectedOptions[0]?.dataset.costo;
      if (costo && !$('#c-total', d).value.trim()) $('#c-total', d).value = pesosEditable(Number(costo));
    });
    const guardar = async (e) => {
      e?.preventDefault();
      const total = parsearPesos($('#c-total', d).value);
      if (!total || total <= 0) return ($('#c-error', d).textContent = 'Escribí el total de la compra.');
      const ingreso = $('#c-ingreso', d).value;
      try {
        await post('/compras', {
          proveedor_id: Number($('#c-prov', d).value),
          fecha: $('#c-fecha', d).value || null,
          numero_comprobante: $('#c-nro', d).value.trim() || null,
          total,
          detalle: $('#c-detalle', d).value.trim() || null,
          ingreso_id: ingreso ? Number(ingreso) : null,
        });
        m.cerrar(true);
      } catch (err) {
        $('#c-error', d).textContent = err.message;
      }
    };
    $('form', d).addEventListener('submit', guardar);
    $('[data-aceptar]', d).addEventListener('click', guardar);
    if (await m.resultado) {
      exito('Compra registrada.');
      await cargar();
      render();
    }
  }

  async function nuevoPago(proveedorId = null, { compra_id = null, saldo = null } = {}) {
    const conDeuda = proveedores.filter((p) => p.saldo > 0);
    if (!conDeuda.length) return exito('No hay deudas con proveedores.');
    const sel = proveedorId ?? conDeuda[0].id;
    const medios = mediosActivos();
    const m = abrirModal({
      titulo: 'Registrar pago a proveedor',
      iconoTitulo: 'hand-coins',
      etiqueta: 'pago',
      contenido: html`<form class="formulario" novalidate>
        <div class="campo"><label for="pg-prov">Proveedor</label>${selectorProveedor('pg-prov', sel)}</div>
        <div class="fila-campos">
          <div class="campo">
            <label for="pg-monto">Monto *</label
            ><input
              id="pg-monto"
              class="entrada entrada-numero"
              inputmode="decimal"
              autofocus
              value="${pesosEditable(saldo ?? proveedores.find((p) => p.id === sel)?.saldo ?? 0)}"
            />
          </div>
          <div class="campo">
            <label for="pg-medio">Medio de pago</label
            ><select id="pg-medio" class="entrada">
              ${medios.map((md) => html`<option value="${md.id}">${md.nombre}</option>`)}
            </select>
          </div>
          <div class="campo">
            <label for="pg-fecha">Fecha</label
            ><input id="pg-fecha" type="date" class="entrada" value="${estado.hoy}" max="${estado.hoy}" />
          </div>
        </div>
        <label class="casilla" id="pg-caja-et"
          ><input type="checkbox" id="pg-caja" checked /> Sale de la caja abierta (efectivo)</label
        >
        <div class="campo"><label for="pg-notas">Notas</label><input id="pg-notas" class="entrada" /></div>
        <p class="ayuda-campo">Puede ser un pago parcial: el resto queda como deuda.</p>
        <p id="pg-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
        <button type="submit" hidden></button>
      </form>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('check')} Registrar pago</button>`,
    });
    const d = m.dialogo;
    const medioSel = () => medios.find((x) => x.id === Number($('#pg-medio', d).value));
    const actualizarCaja = () => ($('#pg-caja-et', d).hidden = !medioSel().es_efectivo);
    $('#pg-medio', d).addEventListener('change', actualizarCaja);
    $('#pg-prov', d).addEventListener('change', () => {
      const p = proveedores.find((x) => x.id === Number($('#pg-prov', d).value));
      $('#pg-monto', d).value = pesosEditable(Math.max(p.saldo, 0));
    });
    actualizarCaja();
    const guardar = async (e) => {
      e?.preventDefault();
      const monto = parsearPesos($('#pg-monto', d).value);
      if (!monto || monto <= 0) return ($('#pg-error', d).textContent = 'Escribí el monto del pago.');
      const prov = Number($('#pg-prov', d).value);
      try {
        await post('/pagos-proveedores', {
          proveedor_id: prov,
          compra_id: prov === proveedorId ? compra_id : null,
          monto,
          medio_pago_id: medioSel().id,
          fecha: $('#pg-fecha', d).value || null,
          notas: $('#pg-notas', d).value.trim() || null,
          desde_caja: medioSel().es_efectivo ? $('#pg-caja', d).checked : false,
        });
        m.cerrar(true);
      } catch (err) {
        $('#pg-error', d).textContent = err.message;
      }
    };
    $('form', d).addEventListener('submit', guardar);
    $('[data-aceptar]', d).addEventListener('click', guardar);
    if (await m.resultado) {
      exito('Pago registrado.');
      await cargar();
      render();
    }
  }

  async function cuentaCorriente(id) {
    const cc = await get(`/proveedores/${id}/cuenta-corriente`).catch(mostrarError);
    if (!cc) return;
    const m = abrirModal({
      titulo: `Cuenta corriente · ${cc.proveedor.razon_social}`,
      iconoTitulo: 'list',
      ancho: 'muy-ancho',
      contenido: html`<div class="total-linea" style="font-size: 1.2rem">
          <span>Saldo (lo que le debés)</span
          ><strong style="color: ${cc.saldo > 0 ? 'var(--peligro)' : 'var(--exito)'}"
            >${pesos(cc.saldo)}</strong
          >
        </div>
        ${
          cc.movimientos.length
            ? html`<div class="tabla-envoltura" style="max-height: 420px">
                <table class="tabla">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Movimiento</th>
                      <th class="num">Debe (compras)</th>
                      <th class="num">Haber (pagos)</th>
                      <th class="num">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${cc.movimientos.map(
                      (mv) =>
                        html`<tr>
                          <td>${fecha(mv.fecha)}</td>
                          <td>${mv.descripcion}</td>
                          <td class="num">${mv.debe ? pesos(mv.debe) : ''}</td>
                          <td class="num">${mv.haber ? pesos(mv.haber) : ''}</td>
                          <td class="num"><strong>${pesos(mv.saldo)}</strong></td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>`
            : estadoVacio({
                icono: 'list',
                titulo: 'Sin movimientos',
                texto: 'Todavía no hay compras ni pagos con este proveedor.',
              })
        }`,
      pie: html`<button class="btn" id="cc-exportar">${icono('file-spreadsheet')} Exportar</button
        ><button class="btn btn-primario" data-cerrar autofocus>Cerrar</button>`,
    });
    $('#cc-exportar', m.dialogo).addEventListener('click', () =>
      exportarExcel(`cuenta-corriente-${cc.proveedor.razon_social.replace(/[^\w]+/g, '-')}.xlsx`, [
        {
          nombre: 'Cuenta corriente',
          filas: cc.movimientos.map((mv) => ({
            fecha: mv.fecha.slice(0, 10),
            movimiento: mv.descripcion,
            debe: mv.debe / 100,
            haber: mv.haber / 100,
            saldo: mv.saldo / 100,
          })),
        },
      ]).catch(mostrarError),
    );
  }

  await cargar();
  render();
  return {};
}
