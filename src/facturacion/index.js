import { join } from 'node:path';
import { FacturadorDeshabilitado } from './FacturadorDeshabilitado.js';
import { FacturadorSimulado } from './FacturadorSimulado.js';
import { FacturadorArca } from './FacturadorArca.js';

export {
  Facturador,
  FacturacionNoConfigurada,
  TIPOS_COMPROBANTE,
  NOMBRES_COMPROBANTE,
} from './Facturador.js';
export { FacturadorDeshabilitado, FacturadorSimulado, FacturadorArca };

/** Crea el facturador que corresponde a la configuración actual. */
export function crearFacturador(config, { ultimoNumero, hoy, dataDir }) {
  switch (config.modo) {
    case 'simulado':
      return new FacturadorSimulado({ ultimoNumero, hoy });
    case 'arca':
      return new FacturadorArca({
        cuit: config.cuit,
        puntoVenta: config.punto_venta,
        ambiente: config.ambiente,
        rutaCertificado: join(dataDir, 'cert', 'certificado.crt'),
        rutaClave: join(dataDir, 'cert', 'clave.key'),
      });
    default:
      return new FacturadorDeshabilitado();
  }
}
