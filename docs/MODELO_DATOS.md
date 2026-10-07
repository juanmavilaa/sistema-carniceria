# Modelo de datos

Base SQLite en `data/carniceria.db` (modo WAL, claves foráneas activadas). Migraciones versionadas en
`src/db/migraciones/NNN_nombre.sql`, aplicadas automáticamente al arrancar (tabla `esquema_version`).

**Convenciones:** dinero en **centavos**, cantidades en **gramos** (productos por kg) o **unidades**,
porcentajes en **puntos básicos** (1 % = 100), fechas en hora local `YYYY-MM-DD HH:MM:SS`. Todo entero.

## Diagrama

```mermaid
erDiagram
  categorias ||--o{ productos : "clasifica"
  categorias ||--o{ gastos : "clasifica"
  productos ||--o{ movimientos_stock : "tiene"
  productos ||--o{ historial_precios : "tiene"
  lotes_precios ||--o{ historial_precios : "agrupa"
  cajas ||--o{ caja_movimientos : "registra"
  cajas ||--o{ caja_arqueos : "cierra con"
  cajas ||--o{ ventas : "contiene"
  medios_pago ||--o{ caja_movimientos : "por medio"
  medios_pago ||--o{ venta_pagos : "por medio"
  medios_pago ||--o{ caja_arqueos : "por medio"
  ventas ||--|{ venta_items : "tiene"
  ventas ||--|{ venta_pagos : "se paga con"
  productos ||--o{ venta_items : "vendido en"
  ventas ||--o{ comprobantes : "factura / nota de crédito"
  comprobantes ||--o| comprobantes : "NC asociada a"
  plantillas_desposte ||--|{ plantilla_cortes : "define"
  productos ||--o{ plantilla_cortes : "corte"
  proveedores ||--o{ ingresos_mercaderia : "entrega"
  plantillas_desposte ||--o{ ingresos_mercaderia : "usada en"
  ingresos_mercaderia ||--|{ ingreso_items : "tiene"
  productos ||--o{ ingreso_items : "ingresa"
  proveedores ||--o{ compras : "factura"
  ingresos_mercaderia ||--o| compras : "vinculada a"
  proveedores ||--o{ pagos_proveedores : "cobra"
  compras ||--o{ pagos_proveedores : "se paga con"
  caja_movimientos ||--o| pagos_proveedores : "si sale de caja"
  caja_movimientos ||--o| gastos : "si sale de caja"
  medios_pago ||--o{ gastos : "por medio"

  configuracion {
    text clave PK
    text valor "JSON"
  }
  categorias {
    int id PK
    text nombre
    text tipo "producto|gasto"
    int orden
    int activo
  }
  medios_pago {
    int id PK
    text codigo UK
    text nombre
    int es_efectivo
    int activo
    int orden
  }
  productos {
    int id PK
    text nombre
    text nombre_busqueda
    text codigo_barras UK
    int plu UK
    int categoria_id FK
    text unidad "kg|unidad"
    int precio
    int costo
    int stock_minimo
    int stock_actual
    int activo
  }
  historial_precios {
    int id PK
    int producto_id FK
    text fecha
    int precio_anterior
    int precio_nuevo
    int costo_anterior
    int costo_nuevo
    text motivo
    int lote_id FK
  }
  lotes_precios {
    int id PK
    text fecha
    text descripcion
    int cantidad_productos
  }
  movimientos_stock {
    int id PK
    int producto_id FK
    text fecha
    text tipo "venta|ingreso|ajuste|merma|anulacion"
    int cantidad
    int stock_resultante
    text motivo
    text referencia_tipo
    int referencia_id
  }
  cajas {
    int id PK
    text abierta_en
    text cerrada_en
    int fondo_inicial
    text estado "abierta|cerrada"
    int diferencia_total
    text observaciones
  }
  caja_movimientos {
    int id PK
    int caja_id FK
    text fecha
    text tipo "apertura|venta|anulacion|ingreso|retiro|pago_proveedor|gasto"
    int medio_pago_id FK
    int monto
    text descripcion
    text referencia_tipo
    int referencia_id
  }
  caja_arqueos {
    int id PK
    int caja_id FK
    int medio_pago_id FK
    int esperado
    int contado
    int diferencia
  }
  ventas {
    int id PK
    int caja_id FK
    text fecha
    text estado "completada|anulada"
    int subtotal
    text descuento_tipo
    int descuento_valor
    int descuento_monto
    int total
    text anulada_en
    int anulada_caja_id FK
    text anulacion_motivo
    text estado_fiscal "no_facturada|pendiente|facturada|error"
    text fiscal_error
    text receptor_tipo_doc
    text receptor_nro_doc
    text receptor_nombre
    text receptor_condicion_iva
  }
  venta_items {
    int id PK
    int venta_id FK
    int producto_id FK
    text descripcion
    text unidad
    int cantidad
    int precio_unitario
    int importe
    text origen "escaneo|balanza|busqueda|generico"
    text codigo_leido
  }
  venta_pagos {
    int id PK
    int venta_id FK
    int medio_pago_id FK
    int monto
    int recibido
    int vuelto
  }
  ventas_suspendidas {
    int id PK
    text creada_en
    text descripcion
    int total
    text datos "JSON"
  }
  comprobantes {
    int id PK
    int venta_id FK
    text clase "factura|nota_credito"
    int tipo_comprobante
    text letra "A|B|C"
    int punto_venta
    int numero
    text fecha_emision
    text cae
    text cae_vencimiento
    int importe_total
    int importe_neto
    int importe_iva
    text receptor_tipo_doc
    text receptor_nro_doc
    text estado "pendiente|autorizado|rechazado|error"
    int simulado
    int comprobante_asociado_id FK
    text qr_datos
    text respuesta
    text error
  }
  plantillas_desposte {
    int id PK
    text nombre UK
    text descripcion
    int merma
    int activo
  }
  plantilla_cortes {
    int id PK
    int plantilla_id FK
    int producto_id FK
    int porcentaje
    int orden
  }
  proveedores {
    int id PK
    text razon_social
    text cuit
    text telefono
    text rubro
    text notas
    int activo
  }
  ingresos_mercaderia {
    int id PK
    text fecha
    text tipo "directo|desposte"
    int proveedor_id FK
    int plantilla_id FK
    text descripcion
    int peso_total
    int merma
    int costo_total
    text notas
  }
  ingreso_items {
    int id PK
    int ingreso_id FK
    int producto_id FK
    int cantidad
    int costo_unitario
  }
  compras {
    int id PK
    int proveedor_id FK
    text fecha
    text numero_comprobante
    int total
    text detalle
    int ingreso_id FK
  }
  pagos_proveedores {
    int id PK
    int proveedor_id FK
    int compra_id FK
    text fecha
    int monto
    int medio_pago_id FK
    int caja_movimiento_id FK
    text notas
  }
  gastos {
    int id PK
    text fecha
    int categoria_id FK
    int monto
    int medio_pago_id FK
    text nota
    int caja_movimiento_id FK
  }
  auditoria {
    int id PK
    text fecha
    text accion
    text entidad
    int entidad_id
    text detalle "JSON"
  }
```

## Notas por área

### Configuración

Una fila por clave con su valor en JSON: `comercio`, `ticket`, `apariencia`, `semana_inicio`, `redondeo`,
`descuentos`, `respaldos`, `balanza` (preset + formato del parser), `facturacion` (modo, condición fiscal, CUIT,
punto de venta, ambiente, alícuota, umbral de identificación de Factura B —sin valor por defecto: verificar
valor vigente—, "facturar todas"), `asistente_completado` y `pin_hash` (nunca se envía al navegador).

### Invariantes que verifican las pruebas

- `productos.stock_actual` = suma de `movimientos_stock.cantidad` del producto.
- Esperado de una caja por medio de pago = suma de `caja_movimientos.monto` de ese medio.
- Suma de `venta_pagos.monto` de las ventas de una caja = suma de movimientos de tipo `venta` de esa caja.
- `ventas.total` = `subtotal − descuento_monto`; `venta_pagos.monto` es lo aplicado (lo recibido menos el vuelto).
- Solo puede haber **una caja abierta** (índice único parcial sobre `cajas.estado = 'abierta'`).
- Saldo de proveedor = suma de `compras.total` − suma de `pagos_proveedores.monto`.

### Facturación (preparada)

- `ventas.estado_fiscal`: `no_facturada` (por defecto), `pendiente` (en proceso), `facturada`, `error` (queda
  en la cola de pendientes para reintentar).
- `comprobantes` guarda facturas y notas de crédito (`comprobante_asociado_id` apunta a la factura), con
  `tipo_comprobante` según códigos de ARCA (1/6/11 facturas A/B/C; 3/8/13 notas de crédito A/B/C), CAE y
  vencimiento, datos del receptor, importes neto/IVA y `simulado = 1` para el modo de prueba.

### Índices principales

`ventas(fecha)`, `ventas(caja_id)`, `ventas(estado_fiscal)`, `venta_items(venta_id)`, `venta_items(producto_id)`,
`venta_pagos(venta_id)`, `movimientos_stock(producto_id, id)`, `productos(nombre_busqueda)`,
`caja_movimientos(caja_id)`, `compras(fecha)`, `gastos(fecha)`, y los únicos de código de barras y PLU.
