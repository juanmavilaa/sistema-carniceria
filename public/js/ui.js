// Utilidades de interfaz: plantillas seguras, íconos, modales, avisos y confirmaciones.
import { ICONOS } from '/vendor/iconos.js';
import {
  formatearPesos,
  formatearCantidad,
  formatearKg,
  formatearPorcentaje,
  parsearPesos,
  parsearKg,
  parsearPorcentaje,
} from '/compartido/dinero.js';

export {
  formatearPesos,
  formatearCantidad,
  formatearKg,
  formatearPorcentaje,
  parsearPesos,
  parsearKg,
  parsearPorcentaje,
};

// ------------------------------------------------------------------ Plantillas

class Crudo {
  constructor(texto) {
    this.texto = texto;
  }
  toString() {
    return this.texto;
  }
}

/** Marca un texto como HTML ya seguro. */
export const crudo = (texto) => new Crudo(String(texto));

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapar = (v) => String(v).replace(/[&<>"']/g, (c) => ESCAPES[c]);

function valor(v) {
  if (v == null || v === false) return '';
  if (v instanceof Crudo) return v.texto;
  if (Array.isArray(v)) return v.map(valor).join('');
  return escapar(v);
}

/** Plantilla HTML que escapa todas las interpolaciones salvo las marcadas con crudo() o html``. */
export function html(partes, ...valores) {
  let salida = partes[0];
  valores.forEach((v, i) => {
    salida += valor(v) + partes[i + 1];
  });
  return new Crudo(salida);
}

/** SVG de un ícono de Lucide (solo los que usa la interfaz, ver scripts/vendorizar.js). */
const cacheIconos = new Map();
function svgIcono(nombre, clase = '') {
  const clave = `${nombre}|${clase}`;
  if (!cacheIconos.has(clave)) {
    const nodos = ICONOS[nombre] ?? [];
    const hijos = nodos
      .map(
        ([etiqueta, attrs]) =>
          `<${etiqueta} ${Object.entries(attrs)
            .map(([k, v]) => `${k}="${v}"`)
            .join(' ')}/>`,
      )
      .join('');
    cacheIconos.set(
      clave,
      `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-${nombre} ${clase}" aria-hidden="true" focusable="false">${hijos}</svg>`,
    );
  }
  return cacheIconos.get(clave);
}

/** Ícono como SVG en línea. */
export const icono = (nombre, clase = '') => crudo(svgIcono(nombre, clase));

/** Convierte marcas <i data-lucide="..."> que pudieran quedar en SVG. */
export function refrescarIconos(raiz = document) {
  raiz.querySelectorAll?.('i[data-lucide]').forEach((i) => {
    i.outerHTML = svgIcono(i.dataset.lucide, i.className);
  });
}

/** Reemplaza el contenido de un elemento. */
export function pintar(elemento, contenido) {
  elemento.innerHTML = valor(contenido);
  mejorarArchivos(elemento);
  refrescarIconos(elemento);
  hacerTablasEnfocables(elemento);
}

/**
 * Reemplaza el aspecto del selector de archivos nativo (que muestra el texto en el idioma del navegador)
 * por un botón "Elegir archivo" y el nombre elegido. El campo original sigue siendo el que se usa.
 */
export function mejorarArchivos(raiz) {
  raiz.querySelectorAll?.('input[type="file"]:not([data-mejorado])').forEach((input) => {
    input.dataset.mejorado = '1';
    input.classList.add('archivo-nativo');
    const contenedor = document.createElement('div');
    contenedor.className = 'archivo';
    input.parentNode.insertBefore(contenedor, input);
    contenedor.appendChild(input);
    const boton = document.createElement('label');
    boton.htmlFor = input.id;
    boton.className = 'btn';
    boton.innerHTML = `${svgIcono('folder-open')} Elegir archivo`;
    const nombre = document.createElement('span');
    nombre.className = 'archivo-nombre';
    nombre.textContent = 'Ningún archivo elegido';
    contenedor.append(boton, nombre);
    input.addEventListener('change', () => {
      nombre.textContent = input.files?.[0]?.name ?? 'Ningún archivo elegido';
    });
  });
}

/** Las tablas con desplazamiento tienen que poder recorrerse con el teclado. */
export function hacerTablasEnfocables(raiz) {
  raiz.querySelectorAll?.('.tabla-envoltura:not([tabindex])').forEach((t) => {
    t.setAttribute('tabindex', '0');
    t.setAttribute('role', 'region');
    const titulo = t.closest('.tarjeta, .modal-cuerpo')?.querySelector('h2, h3')?.textContent?.trim();
    t.setAttribute('aria-label', titulo ? `Tabla: ${titulo}` : 'Tabla');
  });
}

export const $ = (selector, raiz = document) => raiz.querySelector(selector);
export const $$ = (selector, raiz = document) => [...raiz.querySelectorAll(selector)];

let contadorIds = 0;
export const idUnico = (prefijo = 'id') => `${prefijo}-${++contadorIds}`;

// ------------------------------------------------------------------ Formato

export const pesos = (centavos) => formatearPesos(centavos);
export const cantidad = (c, unidad) => formatearCantidad(c, unidad);

export function fechaHora(texto) {
  if (!texto) return '';
  const [f, h = ''] = texto.split(' ');
  const [a, m, d] = f.split('-');
  return `${d}/${m}/${a}${h ? ` ${h.slice(0, 5)}` : ''}`;
}

export const fecha = (texto) => fechaHora(texto).slice(0, 10);

/** 30712345671 → "30-71234567-1" */
export function cuit(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : String(texto ?? '');
}
export const hora = (texto) => (texto ?? '').slice(11, 16);

/** Fecha local 'YYYY-MM-DD'. */
export function hoyLocal(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function sumarDiasLocal(texto, dias) {
  const [a, m, d] = texto.split('-').map(Number);
  return hoyLocal(new Date(a, m - 1, d + dias, 12));
}

/** Convierte centavos a texto editable "12345,50". */
export function pesosEditable(centavos) {
  if (centavos == null) return '';
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const resto = abs % 100;
  return `${negativo ? '-' : ''}${Math.floor(abs / 100)}${resto ? `,${String(resto).padStart(2, '0')}` : ''}`;
}

export function kgEditable(gramos) {
  if (gramos == null) return '';
  return formatearKg(gramos).replace(' kg', '').replace(/\./g, '');
}

// ------------------------------------------------------------------ Avisos

export function aviso(mensaje, { tipo = 'info', duracion = 4500, acciones = [] } = {}) {
  const cont = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  const iconos = { exito: 'circle-check', error: 'circle-alert', aviso: 'triangle-alert', info: 'info' };
  el.innerHTML = String(
    html`${icono(iconos[tipo] ?? 'info')}
      <div class="cuerpo">
        <div>${mensaje}</div>
        ${
          acciones.length
            ? html`<div class="acciones">
                ${acciones.map((a, i) => html`<button class="btn btn-chico" data-i="${i}">${a.texto}</button>`)}
              </div>`
            : ''
        }
      </div>
      <button class="btn btn-fantasma btn-icono btn-chico" aria-label="Cerrar aviso">${icono('x')}</button>`,
  );
  refrescarIconos(el);
  const cerrar = () => el.remove();
  el.querySelector('[aria-label="Cerrar aviso"]').addEventListener('click', cerrar);
  el.querySelectorAll('[data-i]').forEach((b) =>
    b.addEventListener('click', () => {
      acciones[Number(b.dataset.i)].accion();
      cerrar();
    }),
  );
  cont.appendChild(el);
  if (duracion) setTimeout(cerrar, duracion);
  return cerrar;
}

export const exito = (m, o) => aviso(m, { tipo: 'exito', ...o });
export const error = (m, o) => aviso(m, { tipo: 'error', duracion: 7000, ...o });

/** Muestra el error de una operación (salvo cancelaciones del usuario). */
export function mostrarError(e) {
  if (e?.cancelado) return;
  console.error(e);
  error(e?.message ?? 'Ocurrió un error.');
}

// ------------------------------------------------------------------ Modales

const pilaModales = [];
export const hayModalAbierto = () => pilaModales.length > 0;

/**
 * Abre un modal. `contenido` es HTML (html``). Devuelve { dialogo, cuerpo, cerrar, resultado }.
 * `alAbrir(dialogo)` permite enganchar eventos. Esc cierra el modal (resultado null).
 */
export function abrirModal({
  titulo,
  iconoTitulo,
  contenido,
  pie = null,
  ancho = '',
  alAbrir,
  alCerrar,
  etiqueta,
}) {
  const dialogo = document.createElement('dialog');
  dialogo.className = `modal ${ancho}`;
  const idTitulo = idUnico('titulo-modal');
  dialogo.setAttribute('aria-labelledby', idTitulo);
  if (etiqueta) dialogo.dataset.modal = etiqueta;
  dialogo.innerHTML = String(html`
    <div class="modal-cabecera">
      <h2 id="${idTitulo}">${iconoTitulo ? icono(iconoTitulo) : ''}${titulo}</h2>
      <button type="button" class="btn btn-fantasma btn-icono cerrar" data-cerrar aria-label="Cerrar">
        ${icono('x')}
      </button>
    </div>
    <div class="modal-cuerpo">${contenido}</div>
    ${pie ? html`<div class="modal-pie">${pie}</div>` : ''}
  `);
  document.body.appendChild(dialogo);
  mejorarArchivos(dialogo);
  refrescarIconos(dialogo);
  hacerTablasEnfocables(dialogo);
  let resolver;
  const resultado = new Promise((r) => (resolver = r));
  let cerrado = false;
  const cerrar = (valorResultado = null) => {
    if (cerrado) return;
    cerrado = true;
    pilaModales.splice(pilaModales.indexOf(dialogo), 1);
    dialogo.close();
    dialogo.remove();
    alCerrar?.(valorResultado);
    resolver(valorResultado);
  };
  dialogo.addEventListener('cancel', (e) => {
    e.preventDefault();
    cerrar(null);
  });
  dialogo.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => cerrar(null)));
  pilaModales.push(dialogo);
  dialogo.showModal();
  const cuerpo = dialogo.querySelector('.modal-cuerpo');
  alAbrir?.(dialogo, cerrar);
  const autofoco = dialogo.querySelector('[autofocus]');
  if (autofoco) {
    autofoco.focus();
    autofoco.select?.();
  }
  return { dialogo, cuerpo, cerrar, resultado };
}

/** Confirmación con botones grandes. Devuelve true/false. */
export function confirmar(
  mensaje,
  { titulo = '¿Confirmás?', textoSi = 'Sí, confirmar', textoNo = 'Cancelar', peligro = false } = {},
) {
  const m = abrirModal({
    titulo,
    iconoTitulo: peligro ? 'triangle-alert' : 'circle-help',
    contenido: html`<p>${mensaje}</p>`,
    pie: html`<button class="btn" data-no>${textoNo}</button>
      <button class="btn ${peligro ? 'btn-peligro' : 'btn-primario'}" data-si autofocus>${textoSi}</button>`,
    alAbrir(d, cerrar) {
      d.querySelector('[data-si]').addEventListener('click', () => cerrar(true));
      d.querySelector('[data-no]').addEventListener('click', () => cerrar(false));
    },
  });
  return m.resultado.then((r) => r === true);
}

/** Pide un dato con un formulario simple. campos: [{nombre, etiqueta, tipo, valor, requerido, ayuda}] */
export function pedirDatos({ titulo, iconoTitulo, descripcion, campos, textoAceptar = 'Aceptar', validar }) {
  const ids = campos.map((c) => idUnico(c.nombre));
  const m = abrirModal({
    titulo,
    iconoTitulo,
    contenido: html`<form class="formulario" novalidate>
      ${descripcion ? html`<p class="descripcion">${descripcion}</p>` : ''}
      ${campos.map(
        (c, i) =>
          html`<div class="campo">
            <label for="${ids[i]}">${c.etiqueta}</label>
            ${
              c.tipo === 'textarea'
                ? html`<textarea
                    id="${ids[i]}"
                    name="${c.nombre}"
                    class="entrada"
                    ${c.requerido ? crudo('required') : ''}
                  >
${c.valor ?? ''}</textarea>`
                : c.tipo === 'select'
                  ? html`<select id="${ids[i]}" name="${c.nombre}" class="entrada">
                      ${c.opciones.map(
                        (o) =>
                          html`<option
                            value="${o.valor}"
                            ${String(o.valor) === String(c.valor) ? crudo('selected') : ''}
                          >
                            ${o.texto}
                          </option>`,
                      )}
                    </select>`
                  : html`<input
                      id="${ids[i]}"
                      name="${c.nombre}"
                      class="entrada ${c.numero ? 'entrada-numero' : ''}"
                      type="${c.tipo ?? 'text'}"
                      value="${c.valor ?? ''}"
                      ${c.inputmode ? crudo(`inputmode="${c.inputmode}"`) : ''}
                      autocomplete="off"
                      ${i === 0 ? crudo('autofocus') : ''}
                      ${c.requerido ? crudo('required') : ''}
                    />`
            }
            ${c.ayuda ? html`<span class="ayuda-campo">${c.ayuda}</span>` : ''}
          </div>`,
      )}
      <p class="error-form" role="alert" style="color: var(--peligro); margin: 0"></p>
      <button type="submit" hidden></button>
    </form>`,
    pie: html`<button class="btn" data-cerrar>Cancelar</button
      ><button class="btn btn-primario" data-aceptar>${textoAceptar}</button>`,
    alAbrir(d, cerrar) {
      const form = d.querySelector('form');
      const enviar = (e) => {
        e?.preventDefault();
        const datos = Object.fromEntries(new FormData(form).entries());
        const problema = validar?.(datos);
        if (problema) {
          d.querySelector('.error-form').textContent = problema;
          return;
        }
        cerrar(datos);
      };
      form.addEventListener('submit', enviar);
      d.querySelector('[data-aceptar]').addEventListener('click', enviar);
    },
  });
  return m.resultado;
}

/** Estado vacío con indicación de qué hacer. */
export function estadoVacio({ icono: ic = 'inbox', titulo, texto, accion }) {
  return html`<div class="vacio">
    <div class="vacio-icono">${icono(ic)}</div>
    <h3>${titulo}</h3>
    <p>${texto}</p>
    ${accion ? html`<button class="btn btn-primario" data-accion-vacio>${accion}</button>` : ''}
  </div>`;
}

/** Carga perezosa de un script de /vendor. */
const scriptsCargados = new Map();
export function cargarScript(src) {
  if (!scriptsCargados.has(src)) {
    scriptsCargados.set(
      src,
      new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
        document.head.appendChild(s);
      }),
    );
  }
  return scriptsCargados.get(src);
}

/** Descarga un Blob como archivo. */
export function descargarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Lee un archivo como texto o ArrayBuffer. */
export function leerArchivo(archivo, modo = 'texto') {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    if (modo === 'buffer') r.readAsArrayBuffer(archivo);
    else if (modo === 'dataurl') r.readAsDataURL(archivo);
    else r.readAsText(archivo);
  });
}

/** Insignia del estado fiscal de una venta. */
export function insigniaFiscal(estado) {
  const mapa = {
    no_facturada: ['No facturada', ''],
    pendiente: ['Pendiente', 'insignia-aviso'],
    facturada: ['Facturada', 'insignia-exito'],
    error: ['Error', 'insignia-peligro'],
  };
  const [texto, clase] = mapa[estado] ?? [estado, ''];
  return html`<span class="insignia ${clase}">${texto}</span>`;
}

/** Botón de ayuda contextual del encabezado de cada pantalla. */
export function botonAyuda(texto) {
  return html`<button
    class="btn btn-fantasma btn-icono"
    data-ayuda-contextual
    title="Ayuda de esta pantalla"
    aria-label="Ayuda de esta pantalla"
    data-texto="${texto}"
  >
    ${icono('circle-help')}
  </button>`;
}
