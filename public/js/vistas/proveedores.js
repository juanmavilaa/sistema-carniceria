// Proveedores: a quién le comprás la mercadería. Lo que te trae cada uno se anota en Mercadería.
import { get, post, put } from '../api.js';
import {
  $,
  $$,
  abrirModal,
  botonAyuda,
  crudo,
  cuit,
  estadoVacio,
  exito,
  html,
  icono,
  pesos,
  pintar,
} from '../ui.js';

export async function montar(contenedor, { navegar } = {}) {
  let proveedores = [];
  let comprado = new Map();

  async function cargar() {
    const [lista, compras] = await Promise.all([get('/proveedores'), get('/compras')]);
    proveedores = lista;
    comprado = new Map();
    for (const c of compras) comprado.set(c.proveedor_id, (comprado.get(c.proveedor_id) ?? 0) + c.total);
  }

  function render() {
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('handshake')} Proveedores</h1>
          <div class="acciones">
            <button class="btn btn-primario" id="nuevo">${icono('plus')} Nuevo proveedor</button>
            <button class="btn" id="mercaderia">${icono('truck')} Registrar mercadería</button>
            ${botonAyuda('Acá cargás a quién le comprás (carne, pollo, cerdo…). Lo que te trae cada proveedor y cuánto cuesta se anota en la pantalla Mercadería.')}
          </div>
        </div>
        <div id="pv-cuerpo"></div>`,
    );
    $('#nuevo', contenedor).addEventListener('click', () => editar(null));
    $('#mercaderia', contenedor).addEventListener('click', () => navegar?.('mercaderia'));
    const cuerpo = $('#pv-cuerpo', contenedor);
    if (!proveedores.length) {
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'users',
          titulo: 'Todavía no hay proveedores',
          texto: 'Cargá a quién le comprás la mercadería.',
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
              <th>Proveedor</th>
              <th>CUIT</th>
              <th>Teléfono</th>
              <th>Rubro</th>
              <th class="num">Total comprado</th>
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
                  <td class="num">${pesos(comprado.get(p.id) ?? 0)}</td>
                  <td class="acciones-fila">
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
  }

  async function editar(p) {
    const m = abrirModal({
      titulo: p ? `Editar ${p.razon_social}` : 'Nuevo proveedor',
      iconoTitulo: 'handshake',
      etiqueta: 'proveedor',
      contenido: html`<form class="formulario" novalidate>
        <div class="campo">
          <label for="pv-razon">Nombre del proveedor *</label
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

  await cargar();
  render();
  return {};
}
