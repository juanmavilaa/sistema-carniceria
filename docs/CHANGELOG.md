# Cambios

## Sin publicar

### Agregado

- **"¿Cómo hago…?" con buscador:** campo "¿Qué querés hacer?" que entiende frases ("cobrar con tarjeta",
  "me olvidé la clave"), más de 60 respuestas agrupadas por tema, botón "Llevame ahí" que abre la pantalla
  correspondiente, capturas, sección "Algo salió mal", guía "Tu primer día" con pasos tildables, glosario y
  atajos. Tecla `/` para volver al buscador.

### Agregado: instructivo de producto nuevo con la balanza iTegra

- "¿Cómo hago…?" explica, en tres partes, cómo agregar un producto nuevo en el sistema, cargarlo en iTegra,
  transmitirlo a la balanza y comprobar la etiqueta; y cómo cambiar un precio en ambos lados.

### Agregado: facturación electrónica ARCA real

- **Facturación automática de lo que no es efectivo:** toda venta con algún pago que no sea en efectivo se factura
  sola al cobrar (consumidor final, sin pedir datos). El efectivo no, salvo la casilla "Facturar también las
  ventas en efectivo". Requiere reiniciar el sistema.

- Conexión completa con ARCA: autenticación (WSAA, firma CMS propia), factura electrónica (WSFEv1), notas de
  crédito, consulta de comprobantes y QR. Factura C y Nota de crédito C (Monotributo); A y B programadas, sin probar.
- Envía la condición frente al IVA del receptor (RG 5616) y exige identificar al consumidor final desde $ 10.000.000.
- El ticket muestra los datos fiscales del emisor, el tipo de comprobante, el receptor, el CAE y el QR (impresión y PDF).
- Si se corta internet al emitir, no se duplican facturas: se consulta a ARCA antes de emitir otra.
- Configuración › Facturación: "Probar conexión" (no emite nada), aviso si el certificado no corresponde al ambiente
  y confirmación antes de activar producción. Pasos en docs/ARCA.md.
- Se corrigió la conexión con el servidor de producción de ARCA (cifrado antiguo que Node rechazaba).

### Cambiado: gráficos del Balance

- Quedan 4 gráficos pensados para el mostrador: **ventas por día contra la semana (o período) anterior**,
  **¿a qué hora se vende más?** (destaca la hora pico), **ventas por categoría** (con kilos) y **lo más
  vendido** (los 8 primeros; la lista completa queda desplegable). Se quitaron "Ventas y gastos por día" y la
  torta de medios de pago (los medios siguen en la tabla, ahora con porcentaje).
- El servidor suma `por_hora` y `por_categoria` a `/api/balance/*` (consultas de solo lectura). **Hay que
  reiniciar el sistema** (`detener.bat` y `iniciar.bat`) para que los datos nuevos aparezcan.

### Cambiado (solo estética)

- Nuevo aspecto de carnicería de barrio en `public/css/carniceria.css` (se carga después de `app.css`): toldo
  a rayas, menú como pizarra con marco de madera, etiqueta de precio para la pantalla activa, total de la caja
  como pizarrón de precios, papel de carnicero de fondo y títulos con tipografía de cartel. No cambia ninguna
  función; para volver al aspecto anterior alcanza con quitar el `<link>` de `public/index.html`.

### Corregido

- `iniciar.bat`: la ruta del log de arranque tenía un carácter de control (`\a` convertido en BEL).
- `npm run seed` (datos de ejemplo) fallaba al anular ventas porque ahora hace falta el código de anulación, y
  usaba medios de pago que ya no existen. Ahora usa el código inicial y cobra con Efectivo y Postnet.
- Configuración › Facturación: los selectores de IVA por categoría no tenían nombre accesible (lectores de
  pantalla).
- Mensaje de error de la nota de crédito con doble punto final.
- `npm run empaquetar` avisa si falta la clave de la licencia, y la guía de instalación explica cómo activar la
  licencia en la PC del local (sin ella el sistema no arranca).

### Pruebas

- Pruebas unitarias, de integración y E2E actualizadas a la interfaz nueva (anulación con código de barras, PIN
  para el balance y las cajas anteriores, Mercadería y Proveedores simplificados, sin Stock en el menú, IVA por
  producto). Nuevas pruebas E2E del código de anulación y de Mercadería. La migración se verificó contra la copia
  de la base real.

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

- Se quitó la pantalla de Stock del menú (el comercio no controla stock): atajos Alt+1..7, sin columna ni campos de stock en Productos, sin avisos de stock en Caja. Los datos y stock.js siguen en disco por si se reactiva.

- Medios de pago unificados en Efectivo (no se factura) y Postnet (se factura). Migración 003: los demás medios quedan inactivos, sin borrar historial.

- Mercadería simplificada: se registra proveedor, producto y precio (tabla compras) y se calcula la ganancia (ventas − mercadería − gastos). Proveedores queda como lista. Sin desposte, plantillas ni cuenta corriente en pantalla; los datos siguen en la base.

- Ayuda (¿Cómo hago…?) actualizada: nueva pestaña de rutina diaria, semanal y mensual con tareas tildables y botón Cómo se hace; respuestas al día con Efectivo/Postnet, pago mixto, facturación automática, ticket automático, mercadería simple y nuevos problemas frecuentes.

- Anulación con código de barras rotativo (Configuración › Código de anulación; el código inicial es fijo y se cambia con el PIN del dueño), pantalla Caja › Ventas anuladas con intentos fallidos, y Cambiar método de pago en el detalle de la venta. Migración 004 (solo tablas nuevas: anulacion_codigos, ventas_cambios_pago).

- HUESOS y GRASA pasan a venderse por unidad (antes por kilo). El historial de ventas anteriores conserva su unidad original.

- Facturación como Responsable Inscripto (Factura A y B, notas de crédito A y B total o parcial) lista pero SIN ACTIVAR: el comercio sigue en Monotributo (Factura C). Activación guiada en Configuración › Facturación (respaldo automático, comprobaciones con ARCA y doble confirmación). IVA por producto, clientes para Factura A, tickets A/B con leyendas (Ley 27.618 y 27.743), resumen fiscal en Balance y cierre de caja, Libro IVA Ventas (CSV/Excel), reintento automático de ventas pendientes, CondicionIVAReceptorId tomada de FEParamGetCondicionIvaReceptor. Migración 005. Pruebas: npm test.
