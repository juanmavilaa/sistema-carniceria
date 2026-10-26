# Cambios

## 1.1.0 — Optimización y paquete para pendrive

### Agregado

- `npm run empaquetar`: arma `dist/SistemaCarniceria.zip` con Node.js incluido, solo dependencias de
  producción y el binario de SQLite para Windows. Se instala sin internet y sin instalar Node.js.
- `instalar.bat` e `iniciar.bat` usan el Node.js del paquete (`runtime\node.exe`) si está.

### Optimizado

- Íconos: de la librería completa (446 KB, más de 2.000 íconos) a solo los 76 que usa la interfaz (16 KB).
- Registro: ya no se escribe una línea por pedido (de ~74 KB a ~0,2 KB cada 60 pedidos).
- Caché del navegador para las librerías grandes; mantenimiento de SQLite (`PRAGMA optimize`) cada hora y
  al cerrar.
- Ventana del sistema sin extensiones, sincronización, servicios en segundo plano ni aceleración gráfica:
  de ~215 MB a ~130 MB de memoria.
- Corregido el ícono "+" del botón Agregar de la caja, que se veía casi invisible.

## 1.0.1 — Revisión previa a la entrega

### Corregido

- **Instalación en una PC limpia:** `npm ci` intentaba compilar SQLite y fallaba sin Visual Studio. Ahora se usa
  el binario precompilado (`--ignore-scripts` en `instalar.bat` y `.npmrc`). Verificado con una instalación
  limpia de solo dependencias de producción.
- **`detener.bat`:** el servidor rechazaba el pedido de apagado (error 415) y se caía al cierre forzado; ahora
  cierra de forma ordenada.
- **Venta en curso desactualizada:** al abrir la Caja se recalcula con los precios y productos actuales (por
  ejemplo tras una actualización de precios), y se limpia al restaurar un respaldo.
- **Importes extremos:** se acotan precios (máx. $ 10.000.000) y totales para no perder precisión.

### Pruebas

- Nuevo recorrido E2E (`04-recorrido-completo`) por edición de productos, precios masivos, importación,
  stock, plantillas, proveedores, todas las secciones de Configuración y cambio de PIN, que falla ante
  cualquier error de consola.

## 1.0.0 — 2026-10-07

Primera versión completa.

### Agregado

- **Caja:** apertura con fondo, ventas por escaneo, etiqueta de balanza, búsqueda e importe manual; edición y
  eliminación de ítems; descuentos por porcentaje o monto (PIN sobre el límite); pagos mixtos con vuelto;
  ventas suspendidas; anulación con PIN (repone stock y revierte la caja); ingresos y retiros; cierre con
  arqueo por medio de pago; historial de cajas; ticket no fiscal 58/80 mm y PDF.
- **Productos:** ABM, importación/exportación Excel/CSV con errores por fila, actualización masiva de precios
  con vista previa y redondeo, historial de precios.
- **Stock:** kg y unidades, historial de movimientos, alertas, ajustes y mermas con PIN, stock negativo con aviso.
- **Mercadería:** ingreso directo e ingreso por desposte con plantillas editables y costo repartido por valor
  de venta.
- **Proveedores y gastos:** compras, pagos totales/parciales (desde la caja si son en efectivo), cuenta
  corriente, deudas y gastos por categoría.
- **Balance:** semana (con comparación), día y rango; medios de pago, ranking, kilos, gráficos, Excel y PDF.
- **Asistente de primer arranque**, ayuda contextual y sección "¿Cómo hago…?".
- **Respaldos** automáticos (diario y al cerrar la caja) con rotación, destino configurable y restauración
  verificada.
- **Facturación ARCA preparada:** interfaz `Facturador`, implementaciones deshabilitada, simulada y esqueleto
  ARCA; modelo de datos fiscal; interfaz y cola de pendientes.
- **Balanza preparada:** parser EAN-13 configurable, presets de ejemplo, pantalla "Probar etiqueta".
- **Windows:** `instalar.bat`, `iniciar.bat`, `detener.bat`, inicio con Windows, logs rotativos.
- **Datos de ejemplo** (`npm run seed`) y vuelta a cero (`npm run reset`).
- **Pruebas:** unitarias, integración, integridad, rendimiento, E2E del día completo, accesibilidad (axe-core)
  y capturas automáticas.
