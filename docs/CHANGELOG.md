# Cambios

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
