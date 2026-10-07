/**
 * Interfaz común de facturación electrónica.
 *
 * solicitud = {
 *   tipo_comprobante: number,   // código ARCA (1 Fac A, 6 Fac B, 11 Fac C, 3 NC A, 8 NC B, 13 NC C)
 *   punto_venta: number,
 *   fecha: 'YYYY-MM-DD',
 *   concepto: 1,                // 1 = productos
 *   importe_total: number,      // centavos
 *   importe_neto: number,       // centavos
 *   importe_iva: number,        // centavos
 *   alicuota_iva: number,       // puntos básicos (2100 = 21 %)
 *   receptor: { tipo_doc: 'CUIT'|'DNI'|'CF', nro_doc: string|null, condicion_iva: string|null },
 *   comprobante_asociado?: { tipo_comprobante, punto_venta, numero }  // solo notas de crédito
 * }
 *
 * resultado = { numero, cae, cae_vencimiento: 'YYYY-MM-DD', qr_datos: string|null, simulado: boolean, respuesta: object }
 */
export class Facturador {
  /** Nombre visible del modo. */
  get nombre() {
    return 'Facturador';
  }

  // eslint-disable-next-line no-unused-vars
  async emitirComprobante(solicitud) {
    throw new Error('No implementado');
  }

  // eslint-disable-next-line no-unused-vars
  async emitirNotaCredito(solicitud) {
    throw new Error('No implementado');
  }

  // eslint-disable-next-line no-unused-vars
  async ultimoComprobante(puntoVenta, tipoComprobante) {
    throw new Error('No implementado');
  }

  /** @returns {Promise<{ disponible: boolean, modo: string, mensaje: string }>} */
  async estado() {
    throw new Error('No implementado');
  }
}

/** Error que indica que la facturación electrónica no está configurada/habilitada. */
export class FacturacionNoConfigurada extends Error {
  constructor(mensaje = 'La facturación electrónica está pendiente de configuración.') {
    super(mensaje);
    this.name = 'FacturacionNoConfigurada';
  }
}

/** Códigos de tipo de comprobante de ARCA usados por el sistema. */
export const TIPOS_COMPROBANTE = {
  factura: { A: 1, B: 6, C: 11 },
  nota_credito: { A: 3, B: 8, C: 13 },
};

export const NOMBRES_COMPROBANTE = {
  1: 'Factura A',
  6: 'Factura B',
  11: 'Factura C',
  3: 'Nota de crédito A',
  8: 'Nota de crédito B',
  13: 'Nota de crédito C',
};
