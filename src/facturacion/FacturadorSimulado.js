import { Facturador } from './Facturador.js';

export const AVISO_SIMULADO = 'COMPROBANTE SIMULADO - SIN VALIDEZ FISCAL';

/**
 * Facturador para tests y demostraciones. Devuelve CAE ficticios marcados como SIMULADOS.
 * NUNCA es válido fiscalmente. Los números se toman de los comprobantes ya guardados.
 */
export class FacturadorSimulado extends Facturador {
  /**
   * @param {{ ultimoNumero: (pv: number, tipo: number) => number, hoy: () => string, fallar?: boolean }} opciones
   */
  constructor({ ultimoNumero, hoy, fallar = false }) {
    super();
    this.ultimoNumero = ultimoNumero;
    this.hoy = hoy;
    this.fallar = fallar;
  }

  get nombre() {
    return 'Simulado (sin validez fiscal)';
  }

  async #emitir(solicitud) {
    if (this.fallar) throw new Error('Error simulado de comunicación con ARCA.');
    const numero = (await this.ultimoComprobante(solicitud.punto_venta, solicitud.tipo_comprobante)) + 1;
    // CAE de 14 dígitos que empieza con 0000 para que sea evidente que no es real.
    const cae = `0000${String(Date.now()).slice(-6)}${String(numero).padStart(4, '0')}`.slice(0, 14);
    const [a, m, d] = this.hoy().split('-').map(Number);
    const venc = new Date(a, m - 1, d + 10, 12);
    const caeVencimiento = `${venc.getFullYear()}-${String(venc.getMonth() + 1).padStart(2, '0')}-${String(venc.getDate()).padStart(2, '0')}`;
    return {
      numero,
      cae,
      cae_vencimiento: caeVencimiento,
      qr_datos: AVISO_SIMULADO,
      simulado: true,
      respuesta: { simulado: true, aviso: AVISO_SIMULADO, resultado: 'A' },
    };
  }

  emitirComprobante(solicitud) {
    return this.#emitir(solicitud);
  }

  async emitirNotaCredito(solicitud) {
    if (!solicitud.comprobante_asociado)
      throw new Error('La nota de crédito necesita el comprobante asociado.');
    return this.#emitir(solicitud);
  }

  async ultimoComprobante(puntoVenta, tipoComprobante) {
    return this.ultimoNumero(puntoVenta, tipoComprobante);
  }

  async estado() {
    return { disponible: true, modo: 'simulado', mensaje: `Modo de prueba: ${AVISO_SIMULADO}.` };
  }
}
