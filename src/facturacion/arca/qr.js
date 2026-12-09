// Código QR de los comprobantes electrónicos: JSON en base64 dentro de https://www.afip.gob.ar/fe/qr/?p=...
// Al escanearlo, ARCA muestra los datos del comprobante para que cualquiera pueda verificarlo.

const URL_QR = 'https://www.afip.gob.ar/fe/qr/?p=';

/**
 * @param {{ fecha: string, cuit: string, puntoVenta: number, tipoComprobante: number, numero: number,
 *           importe: number, tipoDocReceptor: number, nroDocReceptor: string|number, cae: string }} c
 * `importe` está en centavos y `fecha` es 'YYYY-MM-DD'.
 */
export function urlQr(c) {
  const datos = {
    ver: 1,
    fecha: c.fecha,
    cuit: Number(c.cuit),
    ptoVta: c.puntoVenta,
    tipoCmp: c.tipoComprobante,
    nroCmp: c.numero,
    importe: Number((c.importe / 100).toFixed(2)),
    moneda: 'PES',
    ctz: 1,
    tipoDocRec: c.tipoDocReceptor,
    nroDocRec: Number(c.nroDocReceptor),
    tipoCodAut: 'E',
    codAut: Number(c.cae),
  };
  // Se codifican "+" y "/" para que el parámetro viaje intacto en la dirección.
  const base64 = Buffer.from(JSON.stringify(datos))
    .toString('base64')
    .replace(/\+/g, '%2B')
    .replace(/\//g, '%2F');
  return `${URL_QR}${base64}`;
}
