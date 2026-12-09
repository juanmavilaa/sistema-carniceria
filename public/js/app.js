// Arranque de la aplicación: diseño general, navegación, tema y atajos globales.
import { estado, recargarEstado, alCambiarEstado } from './estado.js';
import { alCambiarAutorizacion, post, salirModoDuenio, segundosRestantes, tokenDuenio } from './api.js';
import {
  $,
  abrirModal,
  exito,
  hayModalAbierto,
  html,
  icono,
  mostrarError,
  pedirDatos,
  pintar,
  refrescarIconos,
} from './ui.js';

const VISTAS = [
  { ruta: 'caja', titulo: 'Caja', icono: 'shopping-cart', atajo: 'Alt+1', modulo: './vistas/caja.js' },
  {
    ruta: 'productos',
    titulo: 'Productos',
    icono: 'package',
    atajo: 'Alt+2',
    modulo: './vistas/productos.js',
  },
  // La pantalla de Stock (./vistas/stock.js) ya no está en el menú porque este comercio no controla stock.
  {
    ruta: 'mercaderia',
    titulo: 'Mercadería',
    icono: 'truck',
    atajo: 'Alt+3',
    modulo: './vistas/mercaderia.js',
  },
  {
    ruta: 'proveedores',
    titulo: 'Proveedores',
    icono: 'handshake',
    atajo: 'Alt+4',
    modulo: './vistas/proveedores.js',
  },
  { ruta: 'gastos', titulo: 'Gastos', icono: 'receipt', atajo: 'Alt+5', modulo: './vistas/gastos.js' },
  {
    ruta: 'balance',
    titulo: 'Balance',
    icono: 'chart-column',
    atajo: 'Alt+6',
    modulo: './vistas/balance.js',
  },
  {
    ruta: 'configuracion',
    titulo: 'Configuración',
    icono: 'settings',
    atajo: 'Alt+7',
    modulo: './vistas/configuracion.js',
  },
  { ruta: 'ayuda', titulo: '¿Cómo hago…?', icono: 'circle-help', atajo: 'F1', modulo: './vistas/ayuda.js' },
];

let vistaActual = null;
let rutaActual = null;

// ------------------------------------------------------------------ Tema y apariencia

function contrasteTexto(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return l > 0.4 ? '#111111' : '#ffffff';
}

const consultaOscuro = matchMedia('(prefers-color-scheme: dark)');

export function aplicarApariencia() {
  const ap = estado.configuracion?.apariencia ?? { tema: 'sistema', color_acento: '#b4232a' };
  let tema = ap.tema;
  try {
    const local = localStorage.getItem('tema');
    if (local) tema = local;
  } catch {
    /* sin almacenamiento */
  }
  const oscuro = tema === 'oscuro' || (tema === 'sistema' && consultaOscuro.matches);
  document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro';
  document.documentElement.style.setProperty('--acento', ap.color_acento);
  document.documentElement.style.setProperty('--acento-texto', contrasteTexto(ap.color_acento));
  const ancho = estado.configuracion?.ticket?.ancho ?? 80;
  $('#estilo-impresion').textContent = `@page { size: ${ancho}mm auto; margin: 0; }`;
}

consultaOscuro.addEventListener('change', aplicarApariencia);

function alternarTema() {
  const actual = document.documentElement.dataset.tema;
  const nuevo = actual === 'oscuro' ? 'claro' : 'oscuro';
  try {
    localStorage.setItem('tema', nuevo);
  } catch {
    /* sin almacenamiento */
  }
  aplicarApariencia();
  pintarLateral();
}

// ------------------------------------------------------------------ Estructura

/** Cartel permanente cuando la facturación NO es real (pruebas o simulada): esos comprobantes no tienen validez fiscal. */
function bannerPrueba() {
  const f = estado.configuracion?.facturacion;
  if (!f || f.modo === 'deshabilitado') return '';
  if (f.modo === 'simulado' || f.ambiente !== 'produccion')
    return html`<div class="banner-prueba" role="alert">MODO PRUEBA - SIN VALIDEZ FISCAL</div>`;
  return '';
}

function pintarEstructura() {
  pintar(
    $('#raiz'),
    html`<div class="app">
      <aside class="lateral" aria-label="Menú principal">
        <div class="marca" id="marca"></div>
        <nav class="nav" id="nav"></nav>
        <div class="lateral-pie" id="lateral-pie"></div>
      </aside>
      <div class="principal">
        ${bannerPrueba()}
        <main id="vista" class="vista" tabindex="-1"></main>
      </div>
    </div>`,
  );
  pintarLateral();
}

function pintarLateral() {
  const c = estado.configuracion?.comercio ?? {};
  const marca = $('#marca');
  if (!marca) return;
  pintar(
    marca,
    html`<div class="marca-logo">${c.logo ? html`<img src="${c.logo}" alt="" />` : icono('beef')}</div>
      <div>
        <div class="marca-nombre">${c.nombre ?? 'Carnicería'}</div>
        <div class="marca-sub">${estado.caja ? 'Caja abierta' : 'Caja cerrada'}</div>
      </div>`,
  );
  pintar(
    $('#nav'),
    VISTAS.map(
      (v) =>
        html`<a
          href="#/${v.ruta}"
          data-ruta="${v.ruta}"
          ${v.ruta === rutaActual ? html`aria-current="page"` : ''}
          title="${v.titulo} (${v.atajo})"
          >${icono(v.icono)}<span>${v.titulo}</span><span class="atajo">${v.atajo}</span></a
        >`,
    ),
  );
  const oscuro = document.documentElement.dataset.tema === 'oscuro';
  pintar(
    $('#lateral-pie'),
    html`${
        tokenDuenio()
          ? html`<div class="duenio">
              ${icono('lock-open')}<span
                >Modo dueño <span id="segundos-duenio">${formatearRestante()}</span></span
              >
              <button
                class="btn btn-fantasma btn-icono btn-chico"
                id="btn-bloquear"
                title="Bloquear"
                aria-label="Bloquear modo dueño"
              >
                ${icono('lock')}
              </button>
            </div>`
          : ''
      }
      <button class="btn btn-fantasma" id="btn-cambiar-pin" style="justify-content: flex-start">
        ${icono('key-round')} Cambiar PIN
      </button>
      <button class="btn btn-fantasma" id="btn-tema" style="justify-content: flex-start">
        ${icono(oscuro ? 'sun' : 'moon')} ${oscuro ? 'Tema claro' : 'Tema oscuro'}
      </button>`,
  );
  $('#btn-tema').addEventListener('click', alternarTema);
  $('#btn-cambiar-pin').addEventListener('click', cambiarPin);
  $('#btn-bloquear')?.addEventListener('click', salirModoDuenio);
}

/** Cambio de PIN a un toque: se escribe el PIN actual y el nuevo (dos veces). */
async function cambiarPin() {
  const d = await pedirDatos({
    titulo: 'Cambiar el PIN',
    iconoTitulo: 'key-round',
    descripcion:
      'Escribí tu PIN actual y elegí uno nuevo, de 4 a 8 números. Es el mismo que se usa para anular, ver el balance y entrar a Configuración.',
    campos: [
      { nombre: 'actual', etiqueta: 'PIN actual', tipo: 'password', inputmode: 'numeric', valor: '' },
      {
        nombre: 'nuevo',
        etiqueta: 'PIN nuevo (4 a 8 números)',
        tipo: 'password',
        inputmode: 'numeric',
        valor: '',
      },
      {
        nombre: 'repetido',
        etiqueta: 'Repetí el PIN nuevo',
        tipo: 'password',
        inputmode: 'numeric',
        valor: '',
      },
    ],
    textoAceptar: 'Cambiar PIN',
    validar: (x) =>
      !/^\d{4,8}$/.test(x.nuevo)
        ? 'El PIN nuevo tiene que tener entre 4 y 8 números.'
        : x.nuevo !== x.repetido
          ? 'Los dos PIN nuevos no coinciden.'
          : x.nuevo === x.actual
            ? 'El PIN nuevo tiene que ser distinto del actual.'
            : null,
  });
  if (!d) return;
  try {
    await post('/pin/cambiar', { actual: d.actual, nuevo: d.nuevo });
    salirModoDuenio();
    exito('PIN cambiado. Desde ahora se usa el nuevo.');
  } catch (e) {
    mostrarError(e);
  }
}

function formatearRestante() {
  const s = segundosRestantes();
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

setInterval(() => {
  const el = $('#segundos-duenio');
  if (el) {
    if (!tokenDuenio()) pintarLateral();
    else el.textContent = formatearRestante();
  }
}, 1000);

alCambiarAutorizacion(() => pintarLateral());
alCambiarEstado(() => {
  aplicarApariencia();
  pintarLateral();
});

// ------------------------------------------------------------------ Navegación

export function navegar(ruta) {
  if (location.hash !== `#/${ruta}`) location.hash = `#/${ruta}`;
  else cargarRuta();
}

async function cargarRuta() {
  const ruta = (location.hash.replace(/^#\/?/, '') || 'caja').split('?')[0];
  if (!estado.asistenteCompletado) {
    await montarAsistente();
    return;
  }
  if (!$('#vista')) pintarEstructura();
  const definicion = VISTAS.find((v) => v.ruta === ruta) ?? VISTAS[0];
  if (vistaActual?.desmontar) {
    try {
      vistaActual.desmontar();
    } catch (e) {
      console.error(e);
    }
  }
  rutaActual = definicion.ruta;
  document.title = `${definicion.titulo} · ${estado.configuracion?.comercio?.nombre ?? 'Carnicería'}`;
  pintarLateral();
  const contenedor = $('#vista');
  contenedor.className = 'vista';
  contenedor.innerHTML = '';
  try {
    const modulo = await import(definicion.modulo);
    vistaActual = (await modulo.montar(contenedor, { navegar })) ?? null;
    refrescarIconos(contenedor);
  } catch (e) {
    mostrarError(e);
    pintar(
      contenedor,
      html`<div class="aviso aviso-peligro">
        ${icono('circle-alert')}
        <div>No se pudo abrir esta pantalla: ${e.message}</div>
      </div>`,
    );
  }
}

async function montarAsistente() {
  vistaActual?.desmontar?.();
  rutaActual = 'asistente';
  document.title = 'Bienvenida · Configuración inicial';
  const modulo = await import('./vistas/asistente.js');
  vistaActual = await modulo.montar($('#raiz'), {
    alTerminar: async (destino = 'caja') => {
      await recargarEstado();
      $('#raiz').innerHTML = '';
      pintarEstructura();
      navegar(destino);
    },
  });
}

// ------------------------------------------------------------------ Ayuda contextual y atajos

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-ayuda-contextual]');
  if (!b) return;
  abrirModal({
    titulo: 'Ayuda',
    iconoTitulo: 'circle-help',
    contenido: html`<p>${b.dataset.texto}</p>
      <p class="descripcion">Más ayuda en <a href="#/ayuda">¿Cómo hago…?</a> (F1).</p>`,
    pie: html`<button class="btn btn-primario" data-cerrar autofocus>Entendido</button>`,
  });
});

document.addEventListener('keydown', (e) => {
  if (!estado.asistenteCompletado) return;
  if (e.altKey && /^Digit[1-7]$/.test(e.code) && !hayModalAbierto()) {
    e.preventDefault();
    navegar(VISTAS[Number(e.code.slice(5)) - 1].ruta);
    return;
  }
  if (e.key === 'F1') {
    e.preventDefault();
    if (!hayModalAbierto()) navegar('ayuda');
    return;
  }
  // F5 recargaría la página y se perdería la venta en curso.
  if (e.key === 'F5' || (e.ctrlKey && e.key.toLowerCase() === 'r')) {
    e.preventDefault();
    return;
  }
  vistaActual?.teclas?.(e);
});

window.addEventListener('hashchange', cargarRuta);

// ------------------------------------------------------------------ Arranque

async function iniciar() {
  try {
    await recargarEstado();
    aplicarApariencia();
    if (estado.asistenteCompletado) pintarEstructura();
    await cargarRuta();
  } catch (e) {
    pintar(
      $('#raiz'),
      html`<div class="caja-cerrada">
        <div class="tarjeta">
          <div class="vacio-icono">${icono('circle-alert')}</div>
          <h2>No se pudo conectar con el sistema</h2>
          <p class="descripcion">${e.message}</p>
          <button class="btn btn-primario" onclick="location.reload()">
            ${icono('refresh-cw')} Reintentar
          </button>
        </div>
      </div>`,
    );
  }
}

window.addEventListener('beforeunload', (e) => {
  if (window.__ventaEnCurso) {
    e.preventDefault();
    e.returnValue = '';
  }
});

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
else iniciar();
