// Asistente de primer arranque: datos del comercio, PIN, medios de pago, categorías y productos.
import { get, post } from '../api.js';
import { $, $$, html, icono, leerArchivo, mostrarError, pintar } from '../ui.js';

export async function montar(raiz, { alTerminar }) {
  const sugerencias = (await get('/asistente')).sugerencias;
  const datos = {
    comercio: { nombre: '', direccion: '', telefono: '', cuit: '', logo: null },
    pin: '',
    pin2: '',
    medios_pago: sugerencias.medios_pago.map((m) => m.codigo),
    categorias_producto: [...sugerencias.categorias_producto],
    categorias_gasto: [...sugerencias.categorias_gasto],
    datos_ejemplo: true,
  };
  let paso = 0;
  const PASOS = ['Tu comercio', 'PIN del dueño', 'Medios de pago', 'Categorías', 'Productos'];

  function chips(lista, clave) {
    return html`<div class="chips">
      ${lista.map(
        (c, i) =>
          html`<span class="chip"
            >${c}<button
              class="btn btn-fantasma btn-icono btn-chico"
              data-quitar="${clave}"
              data-i="${i}"
              aria-label="Quitar ${c}"
            >
              ${icono('x')}
            </button></span
          >`,
      )}
    </div>`;
  }

  function contenidoPaso() {
    switch (paso) {
      case 0:
        return html`<p class="descripcion">
            Estos datos aparecen en el menú y en los tickets. Podés cambiarlos después en Configuración.
          </p>
          <div class="campo">
            <label for="a-nombre">Nombre del comercio *</label>
            <input
              id="a-nombre"
              class="entrada"
              value="${datos.comercio.nombre}"
              autocomplete="off"
              placeholder="Ej.: Carnicería Don Pepe"
            />
          </div>
          <div class="fila-campos">
            <div class="campo">
              <label for="a-direccion">Dirección</label
              ><input id="a-direccion" class="entrada" value="${datos.comercio.direccion}" />
            </div>
            <div class="campo">
              <label for="a-telefono">Teléfono</label
              ><input id="a-telefono" class="entrada" value="${datos.comercio.telefono}" />
            </div>
            <div class="campo">
              <label for="a-cuit">CUIT</label
              ><input id="a-cuit" class="entrada" value="${datos.comercio.cuit}" inputmode="numeric" />
            </div>
          </div>
          <div class="campo">
            <label for="a-logo">Logo (opcional)</label>
            <input
              id="a-logo"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              class="entrada"
            />
            <span class="ayuda-campo">Imagen cuadrada de menos de 300 KB.</span>
          </div>`;
      case 1:
        return html`<p class="descripcion">
            El PIN protege las acciones delicadas: configuración, anulaciones, cambios de precio, descuentos
            grandes, ajustes de stock y restauraciones. Para vender no hace falta.
          </p>
          <div class="fila-campos">
            <div class="campo">
              <label for="a-pin">PIN (4 a 8 números) *</label>
              <input
                id="a-pin"
                class="entrada entrada-gigante"
                type="password"
                inputmode="numeric"
                maxlength="8"
                autocomplete="new-password"
                value="${datos.pin}"
              />
            </div>
            <div class="campo">
              <label for="a-pin2">Repetí el PIN *</label>
              <input
                id="a-pin2"
                class="entrada entrada-gigante"
                type="password"
                inputmode="numeric"
                maxlength="8"
                autocomplete="new-password"
                value="${datos.pin2}"
              />
            </div>
          </div>
          <div class="aviso aviso-aviso">
            ${icono('triangle-alert')}
            <div>Anotalo en un lugar seguro: sin el PIN no se puede cambiar la configuración.</div>
          </div>`;
      case 2:
        return html`<p class="descripcion">
            ¿Cómo te pagan los clientes? Marcá los que usás. El efectivo siempre está activo.
          </p>
          <div class="grilla grilla-2">
            ${sugerencias.medios_pago.map(
              (m) =>
                html`<label class="casilla tarjeta" style="margin: 0">
                  <input
                    type="checkbox"
                    data-medio="${m.codigo}"
                    ${datos.medios_pago.includes(m.codigo) ? html`checked` : ''}
                    ${m.es_efectivo ? html`disabled` : ''}
                  />
                  ${m.nombre}</label
                >`,
            )}
          </div>`;
      case 3:
        return html`<p class="descripcion">
            Las categorías ordenan los productos y los gastos. Agregá o quitá las que quieras.
          </p>
          <h3>Categorías de productos</h3>
          ${chips(datos.categorias_producto, 'categorias_producto')}
          <div class="barra-herramientas">
            <div class="campo" style="flex:1">
              <label for="a-cat-p" class="oculto-visual">Nueva categoría de producto</label>
              <input id="a-cat-p" class="entrada" placeholder="Nueva categoría de producto" />
            </div>
            <button class="btn" data-agregar="categorias_producto" data-entrada="a-cat-p">
              ${icono('plus')} Agregar
            </button>
          </div>
          <h3>Categorías de gastos</h3>
          ${chips(datos.categorias_gasto, 'categorias_gasto')}
          <div class="barra-herramientas">
            <div class="campo" style="flex:1">
              <label for="a-cat-g" class="oculto-visual">Nueva categoría de gasto</label>
              <input id="a-cat-g" class="entrada" placeholder="Nueva categoría de gasto" />
            </div>
            <button class="btn" data-agregar="categorias_gasto" data-entrada="a-cat-g">
              ${icono('plus')} Agregar
            </button>
          </div>`;
      default:
        return html`<p class="descripcion">¿Cómo querés empezar con los productos?</p>
          <div class="opciones-grandes">
            <button
              class="opcion-grande"
              data-ejemplo="si"
              aria-pressed="${datos.datos_ejemplo ? 'true' : 'false'}"
            >
              ${icono('sparkles')}<strong>Usar productos de ejemplo</strong
              ><span
                >Cortes vacunos, cerdo, pollo, embutidos y almacén con precios orientativos. Después los
                ajustás.</span
              >
            </button>
            <button
              class="opcion-grande"
              data-ejemplo="importar"
              aria-pressed="${datos.importar ? 'true' : 'false'}"
            >
              ${icono('file-spreadsheet')}<strong>Importar mi planilla</strong
              ><span>Al terminar se abre la importación de productos desde Excel o CSV.</span>
            </button>
            <button
              class="opcion-grande"
              data-ejemplo="no"
              aria-pressed="${!datos.datos_ejemplo && !datos.importar ? 'true' : 'false'}"
            >
              ${icono('package')}<strong>Empezar vacío</strong
              ><span>Cargás tus productos a mano desde la pantalla Productos.</span>
            </button>
          </div>`;
    }
  }

  function render() {
    pintar(
      raiz,
      html`<div class="asistente">
        <div class="asistente-caja tarjeta" style="padding: 28px">
          <div style="display:flex; gap: 14px; align-items:center">
            <div class="marca-logo">${icono('beef')}</div>
            <div>
              <h1>¡Bienvenido!</h1>
              <div class="descripcion">Configuremos el sistema en 5 pasos.</div>
            </div>
          </div>
          <div class="pasos" aria-hidden="true">
            ${PASOS.map((_, i) => html`<div class="paso ${i <= paso ? 'hecho' : ''}"></div>`)}
          </div>
          <h2 style="margin-bottom: 12px">Paso ${paso + 1} de ${PASOS.length}: ${PASOS[paso]}</h2>
          <form class="formulario" id="form-asistente" novalidate>
            ${contenidoPaso()}
            <p
              id="error-asistente"
              role="alert"
              style="color: var(--peligro); margin: 0; min-height: 1.4em"
            ></p>
            <div style="display:flex; gap: 10px; justify-content: space-between">
              <button type="button" class="btn" id="a-atras" ${paso === 0 ? html`disabled` : ''}>
                ${icono('chevron-left')} Atrás
              </button>
              <button type="submit" class="btn btn-primario btn-grande" id="a-siguiente">
                ${paso === PASOS.length - 1 ? html`${icono('check')} Terminar` : html`Siguiente ${icono('chevron-right')}`}
              </button>
            </div>
          </form>
        </div>
      </div>`,
    );
    $('input:not([type=file]):not([type=checkbox])', raiz)?.focus();
    $('#form-asistente').addEventListener('submit', (e) => {
      e.preventDefault();
      siguiente();
    });
    $('#a-atras').addEventListener('click', () => {
      guardarCampos();
      paso -= 1;
      render();
    });
    $$('[data-quitar]', raiz).forEach((b) =>
      b.addEventListener('click', () => {
        datos[b.dataset.quitar].splice(Number(b.dataset.i), 1);
        render();
      }),
    );
    $$('[data-agregar]', raiz).forEach((b) => {
      const entrada = $(`#${b.dataset.entrada}`);
      const agregar = () => {
        const v = entrada.value.trim();
        if (v && !datos[b.dataset.agregar].some((x) => x.toLowerCase() === v.toLowerCase()))
          datos[b.dataset.agregar].push(v);
        render();
        $(`#${b.dataset.entrada}`).focus();
      };
      b.addEventListener('click', (e) => {
        e.preventDefault();
        agregar();
      });
      entrada.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          agregar();
        }
      });
    });
    $$('[data-ejemplo]', raiz).forEach((b) =>
      b.addEventListener('click', (e) => {
        e.preventDefault();
        datos.datos_ejemplo = b.dataset.ejemplo === 'si';
        datos.importar = b.dataset.ejemplo === 'importar';
        render();
      }),
    );
    $('#a-logo')?.addEventListener('change', async (e) => {
      const archivo = e.target.files[0];
      if (!archivo) return;
      if (archivo.size > 300 * 1024) {
        $('#error-asistente').textContent = 'El logo pesa más de 300 KB. Elegí una imagen más chica.';
        e.target.value = '';
        return;
      }
      datos.comercio.logo = await leerArchivo(archivo, 'dataurl');
    });
  }

  function guardarCampos() {
    if (paso === 0) {
      datos.comercio.nombre = $('#a-nombre').value.trim();
      datos.comercio.direccion = $('#a-direccion').value.trim();
      datos.comercio.telefono = $('#a-telefono').value.trim();
      datos.comercio.cuit = $('#a-cuit').value.trim();
    } else if (paso === 1) {
      datos.pin = $('#a-pin').value;
      datos.pin2 = $('#a-pin2').value;
    } else if (paso === 2) {
      datos.medios_pago = $$('[data-medio]', raiz)
        .filter((c) => c.checked || c.disabled)
        .map((c) => c.dataset.medio);
    }
  }

  async function siguiente() {
    guardarCampos();
    const errorEl = $('#error-asistente');
    if (paso === 0 && !datos.comercio.nombre)
      return (errorEl.textContent = 'Escribí el nombre del comercio.');
    if (paso === 1) {
      if (!/^\d{4,8}$/.test(datos.pin))
        return (errorEl.textContent = 'El PIN debe tener entre 4 y 8 números.');
      if (datos.pin !== datos.pin2) return (errorEl.textContent = 'Los dos PIN no coinciden.');
    }
    if (paso < PASOS.length - 1) {
      paso += 1;
      render();
      return;
    }
    const boton = $('#a-siguiente');
    boton.disabled = true;
    boton.textContent = 'Guardando…';
    try {
      await post('/asistente', {
        comercio: datos.comercio,
        pin: datos.pin,
        medios_pago: datos.medios_pago,
        categorias_producto: datos.categorias_producto,
        categorias_gasto: datos.categorias_gasto,
        datos_ejemplo: datos.datos_ejemplo,
      });
      if (datos.importar) {
        try {
          sessionStorage.setItem('abrir-importacion', '1');
        } catch {
          /* sin almacenamiento */
        }
      }
      await alTerminar(datos.importar ? 'productos' : 'caja');
    } catch (e) {
      mostrarError(e);
      boton.disabled = false;
      boton.textContent = 'Terminar';
    }
  }

  render();
  return {};
}
