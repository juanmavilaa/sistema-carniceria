import { Facturador, FacturacionNoConfigurada } from './Facturador.js';

/**
 * Facturador real contra ARCA (ex AFIP). ESQUELETO: todavía no implementado.
 * Ver docs/ARCA.md para el detalle de qué falta, qué datos pedir y cómo probar.
 *
 * Documentación oficial:
 *  - WSAA (autenticación): https://www.afip.gob.ar/ws/documentacion/wsaa.asp
 *  - WSFEv1 (factura electrónica): https://www.afip.gob.ar/ws/documentacion/ws-factura-electronica.asp
 *    (en esa página está el "Manual del desarrollador" vigente de WSFEv1)
 *  - QR en comprobantes: https://www.afip.gob.ar/fe/qr/especificaciones.asp
 *  - Homologación (testing): https://www.afip.gob.ar/ws/documentacion/certificados.asp
 */
export class FacturadorArca extends Facturador {
  /**
   * @param {{ cuit: string, puntoVenta: number, ambiente: 'homologacion'|'produccion',
   *           rutaCertificado: string, rutaClave: string }} opciones
   */
  constructor(opciones) {
    super();
    this.opciones = opciones;
  }

  get nombre() {
    return 'ARCA';
  }

  // TODO(ARCA-1): obtenerTicketAcceso()
  //   - Armar el TRA (loginTicketRequest XML) con uniqueId, generationTime, expirationTime y service "wsfe".
  //   - Firmarlo en formato CMS/PKCS#7 con el certificado y la clave privada (rutaCertificado / rutaClave).
  //   - Llamar a LoginCms del WSAA (homologación: https://wsaahomo.afip.gov.ar/ws/services/LoginCms,
  //     producción: https://wsaa.afip.gov.ar/ws/services/LoginCms).
  //   - Cachear token y sign hasta su vencimiento (12 h) en /data/cert/ta.json.

  // TODO(ARCA-2): ultimoComprobante() → FECompUltimoAutorizado(Auth, PtoVta, CbteTipo).

  // TODO(ARCA-3): emitirComprobante() → FECAESolicitar con FeCabReq (CantReg=1, PtoVta, CbteTipo) y FeDetReq:
  //   Concepto=1, DocTipo (80 CUIT, 96 DNI, 99 consumidor final), DocNro, CbteDesde=CbteHasta=último+1,
  //   CbteFch (yyyymmdd), ImpTotal, ImpNeto, ImpIVA, ImpTotConc=0, ImpOpEx=0, ImpTrib=0, MonId='PES', MonCotiz=1,
  //   CondicionIVAReceptorId (obligatorio según RG vigente), y Iva/AlicIva para A y B (no para C).
  //   Convertir centavos a pesos con 2 decimales. Manejar Observaciones y Errores de la respuesta.

  // TODO(ARCA-4): emitirNotaCredito() → igual que emitirComprobante con CbtesAsoc (Tipo, PtoVta, Nro, Cuit, CbteFch).

  // TODO(ARCA-5): armar qr_datos según la especificación de QR (JSON en base64 en https://www.afip.gob.ar/fe/qr/?p=...).

  async emitirComprobante() {
    throw new FacturacionNoConfigurada(
      'La conexión con ARCA todavía no está implementada (ver docs/ARCA.md).',
    );
  }

  async emitirNotaCredito() {
    throw new FacturacionNoConfigurada(
      'La conexión con ARCA todavía no está implementada (ver docs/ARCA.md).',
    );
  }

  async ultimoComprobante() {
    throw new FacturacionNoConfigurada(
      'La conexión con ARCA todavía no está implementada (ver docs/ARCA.md).',
    );
  }

  async estado() {
    return {
      disponible: false,
      modo: 'arca',
      mensaje: 'Conexión con ARCA no configurada: pendiente de implementación.',
    };
  }
}
