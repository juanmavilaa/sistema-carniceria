-- Modelo de datos inicial del sistema de carnicería.
-- Convenciones:
--   * Importes en CENTAVOS (INTEGER). Nunca REAL.
--   * Cantidades en la unidad base del producto: GRAMOS para productos por kg,
--     UNIDADES para productos por unidad (INTEGER).
--   * Porcentajes en PUNTOS BÁSICOS (1% = 100) (INTEGER).
--   * Fechas en hora local como texto 'YYYY-MM-DD HH:MM:SS'.

CREATE TABLE configuracion (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE categorias (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('producto', 'gasto')),
  orden INTEGER NOT NULL DEFAULT 0,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  UNIQUE (tipo, nombre)
);

CREATE TABLE medios_pago (
  id INTEGER PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  es_efectivo INTEGER NOT NULL DEFAULT 0 CHECK (es_efectivo IN (0, 1)),
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  orden INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE productos (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  -- Nombre en minúsculas y sin acentos, para búsquedas rápidas.
  nombre_busqueda TEXT NOT NULL,
  codigo_barras TEXT UNIQUE,
  plu INTEGER UNIQUE,
  categoria_id INTEGER REFERENCES categorias (id),
  unidad TEXT NOT NULL CHECK (unidad IN ('kg', 'unidad')),
  precio INTEGER NOT NULL CHECK (precio >= 0),
  costo INTEGER CHECK (costo IS NULL OR costo >= 0),
  stock_minimo INTEGER NOT NULL DEFAULT 0,
  stock_actual INTEGER NOT NULL DEFAULT 0,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);
CREATE INDEX idx_productos_nombre ON productos (nombre_busqueda);
CREATE INDEX idx_productos_categoria ON productos (categoria_id);

CREATE TABLE lotes_precios (
  id INTEGER PRIMARY KEY,
  fecha TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  cantidad_productos INTEGER NOT NULL
);

CREATE TABLE historial_precios (
  id INTEGER PRIMARY KEY,
  producto_id INTEGER NOT NULL REFERENCES productos (id),
  fecha TEXT NOT NULL,
  precio_anterior INTEGER,
  precio_nuevo INTEGER,
  costo_anterior INTEGER,
  costo_nuevo INTEGER,
  motivo TEXT NOT NULL,
  lote_id INTEGER REFERENCES lotes_precios (id)
);
CREATE INDEX idx_historial_precios_producto ON historial_precios (producto_id, fecha);

CREATE TABLE movimientos_stock (
  id INTEGER PRIMARY KEY,
  producto_id INTEGER NOT NULL REFERENCES productos (id),
  fecha TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('venta', 'ingreso', 'ajuste', 'merma', 'anulacion')),
  cantidad INTEGER NOT NULL,
  stock_resultante INTEGER NOT NULL,
  motivo TEXT,
  referencia_tipo TEXT,
  referencia_id INTEGER
);
CREATE INDEX idx_movimientos_stock_producto ON movimientos_stock (producto_id, id);
CREATE INDEX idx_movimientos_stock_fecha ON movimientos_stock (fecha);

-- CAJA ---------------------------------------------------------------------

CREATE TABLE cajas (
  id INTEGER PRIMARY KEY,
  abierta_en TEXT NOT NULL,
  cerrada_en TEXT,
  fondo_inicial INTEGER NOT NULL CHECK (fondo_inicial >= 0),
  estado TEXT NOT NULL CHECK (estado IN ('abierta', 'cerrada')),
  diferencia_total INTEGER,
  observaciones TEXT
);
-- Solo puede haber una caja abierta a la vez.
CREATE UNIQUE INDEX idx_cajas_una_abierta ON cajas (estado) WHERE estado = 'abierta';

CREATE TABLE caja_movimientos (
  id INTEGER PRIMARY KEY,
  caja_id INTEGER NOT NULL REFERENCES cajas (id),
  fecha TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (
    tipo IN ('apertura', 'venta', 'anulacion', 'ingreso', 'retiro', 'pago_proveedor', 'gasto')
  ),
  medio_pago_id INTEGER NOT NULL REFERENCES medios_pago (id),
  monto INTEGER NOT NULL,
  descripcion TEXT,
  referencia_tipo TEXT,
  referencia_id INTEGER
);
CREATE INDEX idx_caja_movimientos_caja ON caja_movimientos (caja_id);

CREATE TABLE caja_arqueos (
  id INTEGER PRIMARY KEY,
  caja_id INTEGER NOT NULL REFERENCES cajas (id),
  medio_pago_id INTEGER NOT NULL REFERENCES medios_pago (id),
  esperado INTEGER NOT NULL,
  contado INTEGER NOT NULL,
  diferencia INTEGER NOT NULL,
  UNIQUE (caja_id, medio_pago_id)
);

-- VENTAS -------------------------------------------------------------------

CREATE TABLE ventas (
  id INTEGER PRIMARY KEY,
  caja_id INTEGER NOT NULL REFERENCES cajas (id),
  fecha TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('completada', 'anulada')),
  subtotal INTEGER NOT NULL,
  descuento_tipo TEXT CHECK (descuento_tipo IN ('porcentaje', 'monto')),
  descuento_valor INTEGER,
  descuento_monto INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  anulada_en TEXT,
  anulada_caja_id INTEGER REFERENCES cajas (id),
  anulacion_motivo TEXT,
  -- Estado fiscal (ARCA)
  estado_fiscal TEXT NOT NULL DEFAULT 'no_facturada' CHECK (
    estado_fiscal IN ('no_facturada', 'pendiente', 'facturada', 'error')
  ),
  fiscal_error TEXT,
  -- Datos del receptor (opcionales, para facturación)
  receptor_tipo_doc TEXT CHECK (receptor_tipo_doc IN ('CUIT', 'DNI', 'CF')),
  receptor_nro_doc TEXT,
  receptor_nombre TEXT,
  receptor_condicion_iva TEXT
);
CREATE INDEX idx_ventas_fecha ON ventas (fecha);
CREATE INDEX idx_ventas_caja ON ventas (caja_id);
CREATE INDEX idx_ventas_estado_fiscal ON ventas (estado_fiscal);

CREATE TABLE venta_items (
  id INTEGER PRIMARY KEY,
  venta_id INTEGER NOT NULL REFERENCES ventas (id),
  producto_id INTEGER REFERENCES productos (id),
  descripcion TEXT NOT NULL,
  unidad TEXT NOT NULL CHECK (unidad IN ('kg', 'unidad')),
  cantidad INTEGER NOT NULL CHECK (cantidad > 0),
  precio_unitario INTEGER NOT NULL,
  importe INTEGER NOT NULL,
  origen TEXT NOT NULL CHECK (origen IN ('escaneo', 'balanza', 'busqueda', 'generico')),
  codigo_leido TEXT
);
CREATE INDEX idx_venta_items_venta ON venta_items (venta_id);
CREATE INDEX idx_venta_items_producto ON venta_items (producto_id);

CREATE TABLE venta_pagos (
  id INTEGER PRIMARY KEY,
  venta_id INTEGER NOT NULL REFERENCES ventas (id),
  medio_pago_id INTEGER NOT NULL REFERENCES medios_pago (id),
  monto INTEGER NOT NULL CHECK (monto > 0),
  recibido INTEGER,
  vuelto INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_venta_pagos_venta ON venta_pagos (venta_id);

CREATE TABLE ventas_suspendidas (
  id INTEGER PRIMARY KEY,
  creada_en TEXT NOT NULL,
  descripcion TEXT,
  total INTEGER NOT NULL,
  datos TEXT NOT NULL
);

-- FACTURACIÓN ELECTRÓNICA (ARCA) -------------------------------------------

CREATE TABLE comprobantes (
  id INTEGER PRIMARY KEY,
  venta_id INTEGER NOT NULL REFERENCES ventas (id),
  clase TEXT NOT NULL CHECK (clase IN ('factura', 'nota_credito')),
  -- Código de tipo de comprobante de ARCA (1 Fac A, 6 Fac B, 11 Fac C, 3 NC A, 8 NC B, 13 NC C)
  tipo_comprobante INTEGER NOT NULL,
  letra TEXT NOT NULL CHECK (letra IN ('A', 'B', 'C')),
  punto_venta INTEGER NOT NULL,
  numero INTEGER,
  fecha_emision TEXT NOT NULL,
  cae TEXT,
  cae_vencimiento TEXT,
  importe_total INTEGER NOT NULL,
  importe_neto INTEGER NOT NULL,
  importe_iva INTEGER NOT NULL DEFAULT 0,
  receptor_tipo_doc TEXT,
  receptor_nro_doc TEXT,
  receptor_nombre TEXT,
  receptor_condicion_iva TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('pendiente', 'autorizado', 'rechazado', 'error')),
  simulado INTEGER NOT NULL DEFAULT 0 CHECK (simulado IN (0, 1)),
  comprobante_asociado_id INTEGER REFERENCES comprobantes (id),
  qr_datos TEXT,
  respuesta TEXT,
  error TEXT,
  creado_en TEXT NOT NULL
);
CREATE INDEX idx_comprobantes_venta ON comprobantes (venta_id);

-- MERCADERÍA Y DESPOSTE ----------------------------------------------------

CREATE TABLE plantillas_desposte (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  descripcion TEXT,
  merma INTEGER NOT NULL DEFAULT 0 CHECK (merma >= 0 AND merma <= 10000),
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE plantilla_cortes (
  id INTEGER PRIMARY KEY,
  plantilla_id INTEGER NOT NULL REFERENCES plantillas_desposte (id) ON DELETE CASCADE,
  producto_id INTEGER NOT NULL REFERENCES productos (id),
  porcentaje INTEGER NOT NULL CHECK (porcentaje > 0 AND porcentaje <= 10000),
  orden INTEGER NOT NULL DEFAULT 0,
  UNIQUE (plantilla_id, producto_id)
);

CREATE TABLE proveedores (
  id INTEGER PRIMARY KEY,
  razon_social TEXT NOT NULL,
  cuit TEXT,
  telefono TEXT,
  rubro TEXT,
  notas TEXT,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  creado_en TEXT NOT NULL
);

CREATE TABLE ingresos_mercaderia (
  id INTEGER PRIMARY KEY,
  fecha TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('directo', 'desposte')),
  proveedor_id INTEGER REFERENCES proveedores (id),
  plantilla_id INTEGER REFERENCES plantillas_desposte (id),
  descripcion TEXT,
  peso_total INTEGER,
  merma INTEGER,
  costo_total INTEGER,
  notas TEXT
);
CREATE INDEX idx_ingresos_fecha ON ingresos_mercaderia (fecha);

CREATE TABLE ingreso_items (
  id INTEGER PRIMARY KEY,
  ingreso_id INTEGER NOT NULL REFERENCES ingresos_mercaderia (id),
  producto_id INTEGER NOT NULL REFERENCES productos (id),
  cantidad INTEGER NOT NULL CHECK (cantidad > 0),
  costo_unitario INTEGER
);
CREATE INDEX idx_ingreso_items_ingreso ON ingreso_items (ingreso_id);

-- PROVEEDORES, COMPRAS, PAGOS Y GASTOS -------------------------------------

CREATE TABLE compras (
  id INTEGER PRIMARY KEY,
  proveedor_id INTEGER NOT NULL REFERENCES proveedores (id),
  fecha TEXT NOT NULL,
  numero_comprobante TEXT,
  total INTEGER NOT NULL CHECK (total > 0),
  detalle TEXT,
  ingreso_id INTEGER REFERENCES ingresos_mercaderia (id),
  creado_en TEXT NOT NULL
);
CREATE INDEX idx_compras_proveedor ON compras (proveedor_id);
CREATE INDEX idx_compras_fecha ON compras (fecha);

CREATE TABLE pagos_proveedores (
  id INTEGER PRIMARY KEY,
  proveedor_id INTEGER NOT NULL REFERENCES proveedores (id),
  compra_id INTEGER REFERENCES compras (id),
  fecha TEXT NOT NULL,
  monto INTEGER NOT NULL CHECK (monto > 0),
  medio_pago_id INTEGER NOT NULL REFERENCES medios_pago (id),
  caja_movimiento_id INTEGER REFERENCES caja_movimientos (id),
  notas TEXT,
  creado_en TEXT NOT NULL
);
CREATE INDEX idx_pagos_proveedores_proveedor ON pagos_proveedores (proveedor_id);
CREATE INDEX idx_pagos_proveedores_fecha ON pagos_proveedores (fecha);

CREATE TABLE gastos (
  id INTEGER PRIMARY KEY,
  fecha TEXT NOT NULL,
  categoria_id INTEGER NOT NULL REFERENCES categorias (id),
  monto INTEGER NOT NULL CHECK (monto > 0),
  medio_pago_id INTEGER NOT NULL REFERENCES medios_pago (id),
  nota TEXT,
  caja_movimiento_id INTEGER REFERENCES caja_movimientos (id),
  creado_en TEXT NOT NULL
);
CREATE INDEX idx_gastos_fecha ON gastos (fecha);

-- AUDITORÍA ----------------------------------------------------------------

CREATE TABLE auditoria (
  id INTEGER PRIMARY KEY,
  fecha TEXT NOT NULL,
  accion TEXT NOT NULL,
  entidad TEXT,
  entidad_id INTEGER,
  detalle TEXT
);
CREATE INDEX idx_auditoria_fecha ON auditoria (fecha);
