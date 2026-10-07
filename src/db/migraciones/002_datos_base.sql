-- Datos base: medios de pago habituales.
INSERT INTO medios_pago (codigo, nombre, es_efectivo, activo, orden) VALUES
  ('efectivo', 'Efectivo', 1, 1, 1),
  ('debito', 'Débito', 0, 1, 2),
  ('credito', 'Crédito', 0, 1, 3),
  ('transferencia', 'Transferencia', 0, 1, 4),
  ('qr', 'QR', 0, 1, 5);
