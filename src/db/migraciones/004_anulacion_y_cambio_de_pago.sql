-- Solo agrega tablas nuevas: no modifica ni borra nada de lo existente.

-- Códigos de barras de anulación. Se guarda únicamente el hash; el código en claro nunca se almacena.
CREATE TABLE IF NOT EXISTS anulacion_codigos (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL,
  creado_en TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'revocado')),
  revocado_en TEXT
);

-- Registro de cada cambio de método de pago de una venta.
CREATE TABLE IF NOT EXISTS ventas_cambios_pago (
  id INTEGER PRIMARY KEY,
  venta_id INTEGER NOT NULL REFERENCES ventas (id),
  venta_pago_id INTEGER NOT NULL,
  medio_anterior_id INTEGER NOT NULL REFERENCES medios_pago (id),
  medio_nuevo_id INTEGER NOT NULL REFERENCES medios_pago (id),
  monto INTEGER NOT NULL,
  fecha TEXT NOT NULL,
  caja_id INTEGER,
  terminal TEXT
);
CREATE INDEX IF NOT EXISTS idx_cambios_pago_venta ON ventas_cambios_pago (venta_id);
