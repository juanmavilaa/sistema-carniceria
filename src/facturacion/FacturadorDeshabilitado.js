import { Facturador, FacturacionNoConfigurada } from './Facturador.js';

/** Modo por defecto: no se factura. Las ventas quedan "no facturadas". */
export class FacturadorDeshabilitado extends Facturador {
  get nombre() {
    return 'Deshabilitado';
  }

  async emitirComprobante() {
    throw new FacturacionNoConfigurada();
  }

  async emitirNotaCredito() {
    throw new FacturacionNoConfigurada(
      'Esta venta tiene factura electrónica: para anularla hay que emitir una nota de crédito, pero la facturación está pendiente de configuración.',
    );
  }

  async ultimoComprobante() {
    throw new FacturacionNoConfigurada();
  }

  async estado() {
    return {
      disponible: false,
      modo: 'deshabilitado',
      mensaje: 'Facturación electrónica pendiente de configuración.',
    };
  }
}
