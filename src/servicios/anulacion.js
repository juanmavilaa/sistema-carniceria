import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { hostname } from 'node:os';
import * as repo from '../repositorios/anulacion.js';
import { ErrorNegocio } from '../lib/errores.js';
import { sumarDias } from '../lib/fechas.js';

// Sin caracteres ambiguos (0/O, 1/I): se lee bien en pantalla y con el escáner (Code 128).
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LARGO_CODIGO = 20;
const DIAS_AVISO_ANTIGUEDAD = 30;
// Hash (SHA-256) del código de barras inicial. Rige hasta que el dueño genere uno nuevo.
const HASH_CODIGO_INICIAL = '09e898fa11212e1abc9037ec303f6be4ec90de6adb423f6820269a1ad62a3b3b';

const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');
const normalizar = (codigo) =>
  String(codigo ?? '')
    .trim()
    .toUpperCase();

/**
 * Código de barras secreto para anular ventas. Del código solo se guarda el hash; el valor en claro de uno
 * nuevo se muestra una única vez al generarlo, y para generarlo hay que ingresar el PIN actual del dueño.
 */
export function crearServicioAnulacion(ctx) {
  let sembradoEn = null;
  const terminal = () => hostname();

  /** Si todavía no hay ningún código, deja activo el inicial (una sola vez por base de datos). */
  function asegurarInicial() {
    if (sembradoEn === ctx.db) return;
    if (!repo.hayCodigos(ctx.db)) {
      repo.insertarCodigo(ctx.db, { token_hash: HASH_CODIGO_INICIAL, creado_en: ctx.ahora() });
      ctx.servicios.auditoria.registrar('anulacion_codigo_inicial');
    }
    sembradoEn = ctx.db;
  }

  const codigoActivo = () => {
    asegurarInicial();
    return Boolean(repo.codigoActivo(ctx.db));
  };

  /** Lo único que necesita saber la pantalla de anulación: si hay que escanear un código. */
  const estadoPublico = () => ({ codigo_activo: codigoActivo() });

  function detalle() {
    asegurarInicial();
    const activo = repo.codigoActivo(ctx.db);
    const dias = activo
      ? Math.floor(
          (ctx.reloj().getTime() - new Date(activo.creado_en.replace(' ', 'T')).getTime()) / 86400000,
        )
      : null;
    return {
      activo: activo ? { creado_en: activo.creado_en, dias } : null,
      aviso_antiguo: dias != null && dias > DIAS_AVISO_ANTIGUEDAD,
      historial: repo.historialCodigos(ctx.db),
    };
  }

  /**
   * Genera un código nuevo y revoca el anterior. Pide el PIN actual del dueño (con su límite de intentos).
   * El valor en claro solo se devuelve acá, una vez.
   */
  function generar(pin) {
    asegurarInicial();
    ctx.servicios.seguridad.autorizar(pin); // lanza si el PIN no es correcto o está bloqueado
    let codigo = '';
    for (let i = 0; i < LARGO_CODIGO; i += 1) codigo += ALFABETO[randomInt(ALFABETO.length)];
    const ahora = ctx.ahora();
    ctx.db.transaction(() => {
      repo.revocarActivos(ctx.db, ahora);
      repo.insertarCodigo(ctx.db, { token_hash: sha256(codigo), creado_en: ahora });
      ctx.servicios.auditoria.registrar('anulacion_codigo_generado', { detalle: { terminal: terminal() } });
    })();
    return { codigo, creado_en: ahora };
  }

  /** Compara lo escaneado con el código vigente (comparación de tiempo constante). */
  function codigoCoincide(codigo) {
    asegurarInicial();
    const activo = repo.codigoActivo(ctx.db);
    const texto = normalizar(codigo);
    if (!activo || !texto) return false;
    const a = Buffer.from(sha256(texto), 'hex');
    const b = Buffer.from(activo.token_hash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Para anular: exige el código escaneado cuando hay uno vigente. Registra los intentos fallidos. */
  function exigirCodigoParaAnular(ventaId, codigo) {
    if (codigoCoincide(codigo)) return;
    ctx.servicios.auditoria.registrar('anulacion_codigo_invalido', {
      entidad: 'venta',
      entidad_id: ventaId,
      detalle: { terminal: terminal(), vacio: !normalizar(codigo) },
    });
    throw new ErrorNegocio(
      normalizar(codigo)
        ? 'El código escaneado no es válido o ya fue reemplazado. Escaneá el código vigente.'
        : 'Escaneá el código de barras de anulación.',
      { codigo: 'CODIGO_ANULACION_INVALIDO', estado: 403 },
    );
  }

  // ------------------------------------------------------------ Historial

  function listarAnuladas({ desde, hasta }) {
    const fin = `${sumarDias(hasta, 1)} 00:00:00`;
    const ventas = repo.ventasAnuladas(ctx.db, `${desde} 00:00:00`, fin);
    return {
      ventas,
      totales: { cantidad: ventas.length, total: ventas.reduce((s, v) => s + v.total, 0) },
      intentos_fallidos: repo
        .intentosFallidos(ctx.db, `${desde} 00:00:00`, fin)
        .map((i) => ({ ...i, detalle: i.detalle ? JSON.parse(i.detalle) : null })),
    };
  }

  return {
    estadoPublico,
    codigoActivo,
    detalle,
    generar,
    exigirCodigoParaAnular,
    listarAnuladas,
    terminal,
  };
}
