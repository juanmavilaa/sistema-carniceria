-- Los cobros pasan a dos medios: Efectivo (no se factura) y Postnet (se factura).
-- No se borra nada: los medios anteriores quedan inactivos y siguen figurando en el historial.
INSERT INTO medios_pago (codigo, nombre, es_efectivo, activo, orden)
  SELECT 'postnet', 'Postnet', 0, 1, 2
  WHERE NOT EXISTS (SELECT 1 FROM medios_pago WHERE codigo = 'postnet');

UPDATE medios_pago SET activo = 1, orden = 2 WHERE codigo = 'postnet';
UPDATE medios_pago SET activo = 0 WHERE es_efectivo = 0 AND codigo <> 'postnet';
UPDATE medios_pago SET orden = 1 WHERE es_efectivo = 1;
