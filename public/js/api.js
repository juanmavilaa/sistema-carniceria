// Cliente de la API local. Maneja el PIN del dueño de forma transparente:
// si una acción necesita PIN, lo pide y reintenta.
import { abrirModal, html, icono } from './ui.js';

let token = null;
let expira = 0;
const oyentes = new Set();

export class ErrorApi extends Error {
  constructor(mensaje, datos = {}) {
    super(mensaje);
    this.codigo = datos.codigo;
    this.datos = datos.datos;
    this.estado = datos.estado;
    this.cancelado = Boolean(datos.cancelado);
  }
}

export const tokenDuenio = () => (token && Date.now() < expira ? token : null);
export const segundosRestantes = () => Math.max(0, Math.round((expira - Date.now()) / 1000));

export function alCambiarAutorizacion(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

function avisar() {
  for (const fn of oyentes) fn(Boolean(tokenDuenio()));
}

export function salirModoDuenio() {
  if (token)
    fetch('/api/pin/salir', {
      method: 'POST',
      headers: { 'x-carniceria': '1', 'x-token-duenio': token },
    }).catch(() => {});
  token = null;
  expira = 0;
  avisar();
}

/** Pide el PIN en un modal. Devuelve true si se autorizó. */
export function pedirPin(motivo = 'Esta acción necesita el PIN del dueño.') {
  return abrirModal({
    titulo: 'PIN del dueño',
    iconoTitulo: 'lock',
    etiqueta: 'pin',
    contenido: html`<form class="formulario" novalidate>
      <p>${motivo}</p>
      <div class="campo">
        <label for="campo-pin">PIN</label>
        <input
          id="campo-pin"
          class="entrada entrada-gigante"
          type="password"
          inputmode="numeric"
          autocomplete="off"
          maxlength="8"
          autofocus
        />
      </div>
      <p class="error-pin" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
      <button type="submit" hidden></button>
    </form>`,
    pie: html`<button class="btn" data-cerrar>Cancelar</button
      ><button class="btn btn-primario" data-aceptar>${icono('lock-open')} Desbloquear</button>`,
    alAbrir(d, cerrar) {
      const entrada = d.querySelector('#campo-pin');
      const mensaje = d.querySelector('.error-pin');
      const enviar = async (e) => {
        e?.preventDefault();
        try {
          const r = await crudo('POST', '/pin/verificar', { pin: entrada.value });
          token = r.token;
          expira = Date.now() + r.duracion_segundos * 1000 - 2000;
          avisar();
          cerrar(true);
        } catch (err) {
          mensaje.textContent = err.message;
          entrada.value = '';
          entrada.focus();
        }
      };
      d.querySelector('form').addEventListener('submit', enviar);
      d.querySelector('[data-aceptar]').addEventListener('click', enviar);
    },
  }).resultado.then((r) => r === true);
}

async function crudo(metodo, ruta, cuerpo, { binario = false, tipo } = {}) {
  const headers = { 'x-carniceria': '1' };
  const t = tokenDuenio();
  if (t) headers['x-token-duenio'] = t;
  let body;
  if (cuerpo instanceof Blob || cuerpo instanceof ArrayBuffer) {
    headers['content-type'] = tipo ?? 'application/octet-stream';
    body = cuerpo;
  } else if (cuerpo !== undefined && cuerpo !== null) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(cuerpo);
  }
  let respuesta;
  try {
    respuesta = await fetch(`/api${ruta}`, { method: metodo, headers, body });
  } catch {
    throw new ErrorApi('No hay conexión con el sistema. Verificá que esté abierto (iniciar.bat).', {
      codigo: 'SIN_CONEXION',
    });
  }
  if (binario && respuesta.ok) return respuesta.blob();
  const datos = await respuesta.json().catch(() => null);
  if (!respuesta.ok)
    throw new ErrorApi(datos?.error ?? `Error ${respuesta.status}`, { ...datos, estado: respuesta.status });
  return datos;
}

/** Llama a la API. Si responde PIN_REQUERIDO, pide el PIN y reintenta una vez. */
export async function api(metodo, ruta, cuerpo, opciones = {}) {
  try {
    return await crudo(metodo, ruta, cuerpo, opciones);
  } catch (e) {
    if (e.codigo !== 'PIN_REQUERIDO') throw e;
    const ok = await pedirPin(e.message);
    if (!ok) throw new ErrorApi('Operación cancelada.', { cancelado: true });
    return crudo(metodo, ruta, cuerpo, opciones);
  }
}

/** Asegura modo dueño (pide PIN si hace falta). */
export async function exigirDuenio(motivo) {
  if (tokenDuenio()) return true;
  return pedirPin(motivo);
}

export const get = (ruta) => api('GET', ruta);
export const post = (ruta, cuerpo) => api('POST', ruta, cuerpo ?? {});
export const put = (ruta, cuerpo) => api('PUT', ruta, cuerpo);
export const del = (ruta) => api('DELETE', ruta);
