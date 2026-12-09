// ARCA falso (WSFEv1) para las pruebas: responde como el servicio real, valida lo que recibe y guarda cada pedido.
// Nunca toca la red. Las tablas de parámetros son las que ARCA devolvió en producción (tests/fixtures).
import { readFileSync } from 'node:fs';

const FIXTURE = JSON.parse(
  readFileSync(new URL('../fixtures/arca-parametros.json', import.meta.url), 'utf8'),
);
const CLASE = { 1: 'A', 3: 'A', 6: 'B', 8: 'B', 11: 'C', 13: 'C' };

const campo = (xml, nombre) => new RegExp(`<ar:${nombre}>([^<]*)</ar:${nombre}>`).exec(xml)?.[1] ?? null;
const centavos = (texto) => Math.round(Number(texto) * 100);
const envolver = (op, resultado) =>
  `<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${op}Response xmlns="http://ar.gov.afip.dif.FEV1/"><${op}Result>${resultado}</${op}Result></${op}Response></soap:Body></soap:Envelope>`;
const errores = (lista) =>
  `<Errors>${lista.map((e) => `<Err><Code>${e.codigo}</Code><Msg>${e.mensaje}</Msg></Err>`).join('')}</Errors>`;
const respuesta = (xml) => ({
  ok: true,
  status: 200,
  headers: { get: () => new Date().toUTCString() },
  text: async () => xml,
});

/**
 * @param {{ puntosVenta?: number[], tiposHabilitados?: number[] }} opciones
 * `estado` se puede modificar desde la prueba: rechazar, timeoutAlSolicitar, caido, retardoMs, ultimo, solicitudes…
 */
export function crearArcaFalso({ puntosVenta = [2, 3], tiposHabilitados = [1, 3, 6, 8, 11, 13] } = {}) {
  const estado = {
    puntosVenta,
    ultimo: new Map(), // `${pv}-${tipo}` -> número
    emitidos: new Map(), // `${pv}-${tipo}-${n}` -> datos
    solicitudes: [], // todo FECAESolicitar recibido
    llamadas: [], // nombre de cada operación
    rechazar: null, // { codigo, mensaje } para el próximo FECAESolicitar
    timeoutAlSolicitar: false, // el próximo FECAESolicitar se autoriza pero la respuesta se pierde
    caido: false, // sin conexión
    retardoMs: 0,
    cae: 70000000000000,
  };
  const ultimo = (pv, tipo) => estado.ultimo.get(`${pv}-${tipo}`) ?? 0;

  async function llamar(_url, { headers, body }) {
    const op = /FEV1\/(\w+)"?$/.exec(headers.soapaction ?? '')?.[1];
    estado.llamadas.push(op);
    if (estado.caido) throw new Error('sin conexión');
    if (estado.retardoMs) await new Promise((r) => setTimeout(r, estado.retardoMs));
    switch (op) {
      case 'FEDummy':
        return respuesta(
          envolver(op, '<AppServer>OK</AppServer><DbServer>OK</DbServer><AuthServer>OK</AuthServer>'),
        );
      case 'FEParamGetPtosVenta':
        return respuesta(
          envolver(
            op,
            `<ResultGet>${estado.puntosVenta.map((n) => `<PtoVenta><Nro>${n}</Nro><EmisionTipo>CAE</EmisionTipo><Bloqueado>N</Bloqueado><FchBaja>NULL</FchBaja></PtoVenta>`).join('')}</ResultGet>`,
          ),
        );
      case 'FEParamGetTiposCbte':
        return respuesta(
          envolver(
            op,
            `<ResultGet>${tiposHabilitados.map((id) => `<CbteTipo><Id>${id}</Id><Desc>Tipo ${id}</Desc></CbteTipo>`).join('')}</ResultGet>`,
          ),
        );
      case 'FEParamGetTiposIva':
        return respuesta(
          envolver(
            op,
            `<ResultGet>${FIXTURE.tiposIva.map((t) => `<IvaTipo><Id>${t.id}</Id><Desc>${t.descripcion}</Desc></IvaTipo>`).join('')}</ResultGet>`,
          ),
        );
      case 'FEParamGetCondicionIvaReceptor': {
        const clase = campo(body, 'ClaseCmp');
        const clases = clase ? [clase] : ['A', 'B', 'C'];
        const items = clases.flatMap((c) => FIXTURE.condiciones[c].map((x) => ({ ...x, clase: c })));
        return respuesta(
          envolver(
            op,
            `<ResultGet>${items.map((x) => `<CondicionIvaReceptor><Id>${x.id}</Id><Desc>${x.descripcion}</Desc><Cmp_Clase>${x.clase}</Cmp_Clase></CondicionIvaReceptor>`).join('')}</ResultGet>`,
          ),
        );
      }
      case 'FECompUltimoAutorizado': {
        const pv = Number(campo(body, 'PtoVta'));
        const tipo = Number(campo(body, 'CbteTipo'));
        if (!estado.puntosVenta.includes(pv))
          return respuesta(
            envolver(
              op,
              errores([
                {
                  codigo: 11002,
                  mensaje:
                    'El punto de venta no se encuentra habilitado a usar en el presente WS. Ver metodo FEParamGetPtosVenta',
                },
              ]),
            ),
          );
        return respuesta(
          envolver(
            op,
            `<PtoVta>${pv}</PtoVta><CbteTipo>${tipo}</CbteTipo><CbteNro>${ultimo(pv, tipo)}</CbteNro>`,
          ),
        );
      }
      case 'FECompConsultar': {
        const pv = Number(campo(body, 'PtoVta'));
        const tipo = Number(campo(body, 'CbteTipo'));
        const nro = Number(campo(body, 'CbteNro'));
        const c = estado.emitidos.get(`${pv}-${tipo}-${nro}`);
        if (!c)
          return respuesta(
            envolver(
              op,
              errores([
                {
                  codigo: 602,
                  mensaje: 'No existen datos en nuestros registros para los parametros ingresados.',
                },
              ]),
            ),
          );
        return respuesta(
          envolver(
            op,
            `<ResultGet><DocTipo>${c.docTipo}</DocTipo><DocNro>${c.docNro}</DocNro><CbteDesde>${nro}</CbteDesde><CbteHasta>${nro}</CbteHasta><CbteFch>${c.fecha}</CbteFch><ImpTotal>${(c.total / 100).toFixed(2)}</ImpTotal><Resultado>A</Resultado><CodAutorizacion>${c.cae}</CodAutorizacion><FchVto>${c.vto}</FchVto></ResultGet>`,
          ),
        );
      }
      case 'FECAESolicitar':
        return solicitar(body);
      default:
        throw new Error(`Operación no simulada: ${op}`);
    }
  }

  function solicitar(body) {
    const op = 'FECAESolicitar';
    const pv = Number(campo(body, 'PtoVta'));
    const tipo = Number(campo(body, 'CbteTipo'));
    const clase = CLASE[tipo];
    const numero = Number(campo(body, 'CbteDesde'));
    const total = centavos(campo(body, 'ImpTotal'));
    const neto = centavos(campo(body, 'ImpNeto'));
    const iva = centavos(campo(body, 'ImpIVA'));
    const noGrav = centavos(campo(body, 'ImpTotConc'));
    const exento = centavos(campo(body, 'ImpOpEx'));
    const condicionId = campo(body, 'CondicionIVAReceptorId');
    const ivaItems = [
      ...body.matchAll(
        /<ar:AlicIva><ar:Id>(\d+)<\/ar:Id><ar:BaseImp>([^<]+)<\/ar:BaseImp><ar:Importe>([^<]+)<\/ar:Importe><\/ar:AlicIva>/g,
      ),
    ].map((m) => ({ id: Number(m[1]), base: centavos(m[2]), importe: centavos(m[3]) }));
    const asociado =
      /<ar:CbteAsoc><ar:Tipo>(\d+)<\/ar:Tipo><ar:PtoVta>(\d+)<\/ar:PtoVta><ar:Nro>(\d+)<\/ar:Nro>/.exec(body);
    const registro = {
      pv,
      tipo,
      clase,
      numero,
      total,
      neto,
      iva,
      noGrav,
      exento,
      condicionId: condicionId == null ? null : Number(condicionId),
      docTipo: Number(campo(body, 'DocTipo')),
      docNro: campo(body, 'DocNro'),
      ivaItems,
      asociado: asociado
        ? { tipo: Number(asociado[1]), pv: Number(asociado[2]), numero: Number(asociado[3]) }
        : null,
      xml: body,
      fecha: campo(body, 'CbteFch'),
    };
    estado.solicitudes.push(registro);

    const rechazo = (lista) =>
      respuesta(
        envolver(
          op,
          `<FeCabResp><PtoVta>${pv}</PtoVta><CbteTipo>${tipo}</CbteTipo><Resultado>R</Resultado></FeCabResp>${errores(lista)}`,
        ),
      );
    if (estado.rechazar) {
      const r = estado.rechazar;
      estado.rechazar = null;
      return rechazo([r]);
    }
    // Validaciones que hace ARCA de verdad
    if (!estado.puntosVenta.includes(pv))
      return rechazo([
        { codigo: 11002, mensaje: 'El punto de venta no se encuentra habilitado a usar en el presente WS.' },
      ]);
    if (condicionId == null)
      return rechazo([{ codigo: 10246, mensaje: 'El campo CondicionIVAReceptorId es obligatorio.' }]);
    if (!FIXTURE.condiciones[clase].some((c) => c.id === Number(condicionId)))
      return rechazo([
        { codigo: 10247, mensaje: `CondicionIVAReceptorId no válida para comprobantes clase ${clase}.` },
      ]);
    if (numero !== ultimo(pv, tipo) + 1)
      return rechazo([
        {
          codigo: 10016,
          mensaje: 'El numero o fecha del comprobante no se corresponde con el proximo a autorizar.',
        },
      ]);
    if (total !== noGrav + neto + exento + iva)
      return rechazo([
        {
          codigo: 10048,
          mensaje: 'ImpTotal no es igual a la suma de ImpTotConc + ImpNeto + ImpOpEx + ImpTrib + ImpIVA.',
        },
      ]);
    if (clase !== 'C' && iva !== ivaItems.reduce((s, a) => s + a.importe, 0))
      return rechazo([{ codigo: 10051, mensaje: 'La suma de los importes de IVA no coincide con ImpIVA.' }]);

    estado.cae += 1;
    const cae = String(estado.cae);
    estado.ultimo.set(`${pv}-${tipo}`, numero);
    estado.emitidos.set(`${pv}-${tipo}-${numero}`, {
      cae,
      total,
      fecha: registro.fecha,
      vto: '20261211',
      docTipo: registro.docTipo,
      docNro: registro.docNro,
    });
    if (estado.timeoutAlSolicitar) {
      estado.timeoutAlSolicitar = false;
      return Promise.reject(new Error('timeout')); // ARCA lo autorizó pero la respuesta se perdió
    }
    return respuesta(
      envolver(
        op,
        `<FeCabResp><PtoVta>${pv}</PtoVta><CbteTipo>${tipo}</CbteTipo><FchProceso>20261201100000</FchProceso><CantReg>1</CantReg><Resultado>A</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Concepto>1</Concepto><DocTipo>${registro.docTipo}</DocTipo><DocNro>${registro.docNro}</DocNro><CbteDesde>${numero}</CbteDesde><CbteHasta>${numero}</CbteHasta><CbteFch>${registro.fecha}</CbteFch><Resultado>A</Resultado><CAE>${cae}</CAE><CAEFchVto>20261211</CAEFchVto></FECAEDetResponse></FeDetResp>`,
      ),
    );
  }

  return { llamar, estado, fixture: FIXTURE };
}
