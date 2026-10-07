# Checklist antes de entregar

Marcar cada punto en la PC real del local.

## Instalación

- [ ] Node.js LTS (22 o más nuevo) instalado; `instalar.bat` terminó sin errores.
- [ ] El sistema está en una carpeta fija (por ejemplo `C:\Carniceria`), fuera de OneDrive/Escritorio.
- [ ] Acceso directo "Carnicería - Caja" en el escritorio con el ícono correcto.
- [ ] `iniciar.bat` abre la ventana en modo app; volver a abrirlo con el sistema corriendo solo abre la ventana.
- [ ] `detener.bat` cierra el sistema (la página deja de responder y no queda `data\servidor.pid`).
- [ ] Inicio automático con Windows activado si el cliente lo quiere (`iniciar-con-windows.bat`).
- [ ] La hora y la zona horaria de Windows son correctas (Buenos Aires) y se sincronizan solas.
- [ ] No quedan datos de prueba: si se usó `npm run seed`, ejecutar `npm run reset` antes de entregar.

## Configuración inicial

- [ ] Asistente completo con los datos reales del comercio.
- [ ] **PIN del dueño** definido por el cliente (no `1234`) y anotado por él en un lugar seguro.
- [ ] Medios de pago activos correctos; categorías de productos y gastos revisadas.
- [ ] Productos reales cargados o importados, con precios, unidad (kg/unidad), códigos de barras y PLU.
- [ ] Stock inicial cargado (o decisión explícita de empezar en cero).
- [ ] Plantillas de desposte revisadas con el carnicero (porcentajes reales de su proveedor).
- [ ] Redondeo de precios y límites de descuento acordados.
- [ ] Día de inicio de la semana para el balance.

## Hardware

- [ ] Lector de códigos: escanea en el Bloc de notas y termina con Enter; en la Caja agrega productos.
- [ ] Lector con códigos de productos envasados reales.
- [ ] Impresora térmica: ticket de prueba sin márgenes, ancho correcto (58/80 mm), logo legible.
- [ ] Impresión sin diálogo configurada si se quiere (`IMPRESION_SILENCIOSA=1`).
- [ ] Resolución de pantalla ≥ 1366×768, letra legible desde la posición del carnicero.

## Balanza (ver [BALANZA.md](BALANZA.md))

- [ ] Formato relevado con etiquetas reales y configurado.
- [ ] "Probar etiqueta" interpreta bien PLU, peso/importe y dígito verificador.
- [ ] PLU de la balanza = PLU de cada producto en el sistema.
- [ ] Precios de la balanza iguales a los del sistema.
- [ ] Venta de prueba con etiqueta en la caja.

## Facturación (ver [ARCA.md](ARCA.md))

- [ ] Si todavía no se factura: modo **Deshabilitado** (nunca dejar "Simulado" en producción).
- [ ] Si se factura: integración ARCA implementada y probada en homologación, certificado de producción
      cargado, punto de venta de web services, condición fiscal, alícuotas y monto de identificación de
      Factura B verificados con el contador.

## Respaldos (ver [RESPALDOS.md](RESPALDOS.md))

- [ ] Carpeta de respaldos en pendrive o nube configurada y probada ("Hacer un respaldo ahora").
- [ ] Prueba de **restauración** de un respaldo.
- [ ] El cliente sabe dónde están los respaldos y cómo llevarlos fuera de la PC.

## Prueba de un día completo con el cliente

- [ ] Abrir caja, vender por escaneo, por balanza y por búsqueda, pago mixto con vuelto.
- [ ] Suspender y retomar una venta; anular una venta con PIN.
- [ ] Ingreso de mercadería directo y por desposte.
- [ ] Compra y pago parcial a un proveedor; un gasto.
- [ ] Cierre de caja con arqueo e impresión del cierre.
- [ ] Balance del día y exportación a Excel/PDF.

## Capacitación

- [ ] Recorrido del [MANUAL_USUARIO.md](MANUAL_USUARIO.md) y de la pantalla "¿Cómo hago…?" (F1).
- [ ] Atajos principales: F2 cobrar, F4 buscar, F8/F9 suspender/retomar, Esc cancelar.
- [ ] Qué hacer si el sistema no abre (detener.bat → iniciar.bat; revisar `data\logs`).
