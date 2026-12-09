-- Facturación como Responsable Inscripto (Factura A y B). Solo agrega columnas y tablas: no modifica ni borra datos.
-- Las columnas nuevas llevan valores por defecto, así que todo lo anterior sigue funcionando igual.

-- IVA por producto. 4 = 10,5 % (id de FEParamGetTiposIva). Los productos existentes quedan "sin confirmar".
ALTER TABLE productos ADD COLUMN alicuota_iva INTEGER NOT NULL DEFAULT 4;
ALTER TABLE productos ADD COLUMN iva_confirmado INTEGER NOT NULL DEFAULT 0 CHECK (iva_confirmado IN (0, 1));

-- Alícuota con la que se vendió cada ítem (NULL en las ventas anteriores: se resuelve con el producto al facturar).
ALTER TABLE venta_items ADD COLUMN alicuota_iva INTEGER;

-- Datos de cada comprobante: ambiente, IVA discriminado, ítems facturados y pedido enviado a ARCA.
ALTER TABLE comprobantes ADD COLUMN ambiente TEXT;
ALTER TABLE comprobantes ADD COLUMN iva_detalle TEXT;
ALTER TABLE comprobantes ADD COLUMN items_detalle TEXT;
ALTER TABLE comprobantes ADD COLUMN importe_no_gravado INTEGER NOT NULL DEFAULT 0;
ALTER TABLE comprobantes ADD COLUMN importe_exento INTEGER NOT NULL DEFAULT 0;
ALTER TABLE comprobantes ADD COLUMN solicitud TEXT;
ALTER TABLE comprobantes ADD COLUMN cliente_id INTEGER;

-- Clientes para Factura A (carga manual por CUIT).
CREATE TABLE IF NOT EXISTS clientes (
  id INTEGER PRIMARY KEY,
  cuit TEXT NOT NULL UNIQUE,
  razon_social TEXT NOT NULL,
  condicion_iva TEXT NOT NULL CHECK (condicion_iva IN ('responsable_inscripto', 'monotributo')),
  domicilio TEXT,
  email TEXT,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  creado_en TEXT NOT NULL
);

-- Un comprobante autorizado por ARCA no se puede borrar: se corrige con una nota de crédito.
CREATE TRIGGER IF NOT EXISTS comprobantes_no_borrar_autorizados
BEFORE DELETE ON comprobantes
WHEN OLD.estado = 'autorizado'
BEGIN
  SELECT RAISE(ABORT, 'Un comprobante autorizado no se puede borrar: se corrige con una nota de crédito.');
END;
