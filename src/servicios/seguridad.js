import { randomBytes } from 'node:crypto';
import { hashearPin, pinValido, verificarPin } from '../lib/pin.js';
import { ErrorNegocio, pinRequerido } from '../lib/errores.js';

const DURACION_TOKEN_MS = 5 * 60 * 1000;
const MAX_INTENTOS = 5;
const BLOQUEO_MS = 60 * 1000;

/**
 * PIN del dueño. Al ingresarlo correctamente se entrega un "token de dueño" que vale 5 minutos,
 * para no pedir el PIN en cada acción protegida seguida.
 */
export function crearServicioSeguridad(ctx) {
  const tokens = new Map();
  let intentosFallidos = 0;
  let bloqueadoHasta = 0;
  const ahoraMs = () => ctx.reloj().getTime();

  const tienePin = () => Boolean(ctx.servicios.configuracion.interno.leer('pin_hash'));

  function establecerPin(pin) {
    if (!pinValido(pin)) throw new ErrorNegocio('El PIN debe tener entre 4 y 8 números.');
    ctx.servicios.configuracion.interno.escribir('pin_hash', hashearPin(pin));
  }

  function comprobar(pin) {
    if (ahoraMs() < bloqueadoHasta) {
      const segundos = Math.ceil((bloqueadoHasta - ahoraMs()) / 1000);
      throw new ErrorNegocio(`Demasiados intentos con PIN incorrecto. Esperá ${segundos} segundos.`, {
        codigo: 'PIN_BLOQUEADO',
        estado: 429,
      });
    }
    const ok = verificarPin(String(pin ?? ''), ctx.servicios.configuracion.interno.leer('pin_hash'));
    if (!ok) {
      intentosFallidos += 1;
      ctx.servicios.auditoria.registrar('pin_incorrecto', { detalle: { intentos: intentosFallidos } });
      if (intentosFallidos >= MAX_INTENTOS) {
        bloqueadoHasta = ahoraMs() + BLOQUEO_MS;
        intentosFallidos = 0;
      }
      throw new ErrorNegocio('El PIN no es correcto.', { codigo: 'PIN_INCORRECTO', estado: 403 });
    }
    intentosFallidos = 0;
  }

  /** Verifica el PIN y devuelve un token de dueño temporal. */
  function autorizar(pin) {
    if (!tienePin()) throw new ErrorNegocio('Todavía no se configuró el PIN del dueño.', { estado: 409 });
    comprobar(pin);
    const token = randomBytes(24).toString('hex');
    const expira = ahoraMs() + DURACION_TOKEN_MS;
    tokens.set(token, expira);
    return { token, expira_en: new Date(expira).toISOString(), duracion_segundos: DURACION_TOKEN_MS / 1000 };
  }

  function tokenValido(token) {
    if (!token) return false;
    const expira = tokens.get(token);
    if (!expira) return false;
    if (expira < ahoraMs()) {
      tokens.delete(token);
      return false;
    }
    return true;
  }

  /** Lanza PIN_REQUERIDO si el token no es válido. */
  function exigir(token, motivo) {
    if (!tokenValido(token)) throw pinRequerido(motivo);
  }

  function revocar(token) {
    tokens.delete(token);
  }

  function cambiarPin(actual, nuevo) {
    comprobar(actual);
    establecerPin(nuevo);
    tokens.clear();
    ctx.servicios.auditoria.registrar('pin_cambiado');
  }

  return { tienePin, establecerPin, autorizar, tokenValido, exigir, revocar, cambiarPin };
}
