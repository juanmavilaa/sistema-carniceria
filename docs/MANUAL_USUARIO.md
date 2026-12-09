# Manual del usuario

Este manual explica lo que se hace todos los días. Dentro del sistema, el botón **?** de cada pantalla
muestra una ayuda corta, y la pantalla **¿Cómo hago…?** (tecla **F1**) tiene las respuestas a las dudas más
comunes.

> Para moverse rápido: **Alt+1** Caja · **Alt+2** Productos · **Alt+3** Mercadería ·
> **Alt+4** Proveedores · **Alt+5** Gastos · **Alt+6** Balance · **Alt+7** Configuración.

## 1. Empezar el día: abrir la caja

1. Entrar a **Caja**.
2. Contar el efectivo que hay para dar cambio y escribirlo en **Fondo inicial**.
3. Apretar **Abrir caja**.

## 2. Vender

![Caja con una venta en curso](capturas/02-caja-claro-1366.png)

El campo de arriba (**escáner**) siempre está listo para leer.

- **Producto envasado:** pasar el lector por el código de barras.
- **Etiqueta de la balanza:** pasar el lector por la etiqueta. El producto se agrega con su peso.
- **Producto sin código:** escribir parte del nombre (por ejemplo `vacio`) y Enter, o apretar **F4**. Elegir
  con las flechas y Enter. Escribir el peso en kg (`1,250`) o pasar a **Por importe** para vender "$ 5.000 de
  picada".
- **Algo que no está cargado:** **F6** (importe manual).
- **Varias unidades iguales:** escribir `3*` antes del código (por ejemplo `3*7790001000019`).
- **Corregir:** elegir el ítem con ↑ ↓ y apretar **F3** (editar) o **Supr** (quitar).
- **Descuento:** **F7**. Si supera el límite configurado, al cobrar se pide el PIN del dueño.

## 3. Cobrar

![Cobro con pago mixto](capturas/03-cobro-claro-1366.png)

1. Apretar **F2**.
2. Para pagar todo en efectivo: escribir cuánto entregó el cliente y **Enter**. Se muestra el **vuelto**.
3. Para pagar con tarjeta, transferencia o QR: elegir el medio (**Alt+1** Efectivo, **Alt+2** Postnet) y Enter.
4. **Pago mixto:** elegir el primer medio, escribir el monto y Enter; el resto queda en efectivo: escribir lo
   que entregó y Enter.
5. Después del cobro se puede **imprimir el ticket** o bajarlo en PDF (también **Ctrl+P** reimprime el último).

## 4. Dejar una venta en espera

- **F8** suspende la venta (se le puede poner un nombre, por ejemplo "Señora de rojo").
- **F9** muestra las ventas suspendidas para retomarlas.

## 5. Anular una venta

1. **Caja › Ventas del día** › **Ver** en la venta.
2. **Anular**. **Escanear el código de barras de anulación** con el lector (puede ser la foto del código en el celular) y escribir el motivo.
3. La plata se descuenta de la caja abierta. La venta no se borra: queda en **Caja › Ventas anuladas**.

### Código de barras de anulación

El código inicial es el **7798162838854**. Se cambia cuando el dueño quiere:

1. **Configuración › Código de anulación** y tocar **Generar nuevo código de barras**.
2. Ingresar el **PIN de 4 dígitos** (el mismo de siempre) y confirmar.
3. Aparece el código en pantalla con el aviso _"Sacale una foto ahora. Este código no se vuelve a mostrar."_ Sacarle una foto con el celular. No se puede imprimir ni descargar.
4. El código anterior deja de funcionar en el momento. Si se pierde la foto, se genera uno nuevo.
5. Para anular, se escanea el código con el lector delante de la pantalla del celular.
6. **Conviene rotarlo una vez por mes**, o apenas haya sospecha de que se filtró. La pantalla avisa cuando el código tiene más de 30 días.
7. El PIN no sirve para anular: solo funciona el código vigente. Los intentos con códigos inválidos quedan registrados.

### Ventas anuladas

**Caja › Ventas anuladas.** Elegir **Día** (con selector de fecha) o **Mes**. Cada venta muestra cuándo se hizo y cuándo se anuló, los productos, el método de pago, el monto, la caja y el motivo. Abajo están el total y la cantidad de anuladas, y los **intentos fallidos de anulación** (para detectar usos sospechosos).

### Cambiar el método de pago de una venta

1. **Caja › Ventas del día** › **Ver** › **Cambiar método de pago**. Lo puede hacer cualquier persona, sin código ni PIN.
2. Si la venta tiene más de un pago, elegir cuál. Elegir el método nuevo y confirmar.
3. Los totales de efectivo y Postnet, el cierre de caja y los reportes se corrigen solos. La venta queda marcada como _"Método de pago modificado"_ y el cambio se registra.
4. Reglas: solo ventas cobradas en la **caja que sigue abierta**; no cambia montos ni productos. Pasar de efectivo a Postnet **factura** la venta. Una venta ya **facturada por Postnet** no se puede pasar a efectivo: hay que anularla y cobrarla de nuevo.
   ![Ventas del día](capturas/04-ventas-del-dia-claro-1366.png)

## 6. Sacar o poner plata en la caja

**Caja › Ingreso / retiro**: elegir el tipo, el monto y el motivo (por ejemplo "Retiro para el banco").

## 7. Cerrar la caja

1. **Caja › Cerrar caja**.
2. Contar el efectivo y anotarlo. Revisar el total de Postnet.
3. El sistema muestra la **diferencia** y, al confirmar, hace un **respaldo automático**.
4. Se puede imprimir el resumen del cierre.

## 8. Mercadería

- **Registrar mercadería:** elegir el proveedor, escribir qué trajo (media res, cajones de pollo…) y el precio total.
- Arriba se ve la **ganancia estimada** del período: ventas − mercadería comprada − gastos generales.
- La merma y el despiece los lleva el carnicero: el sistema solo guarda lo comprado y su precio.

## 9. Productos y precios

![Productos](capturas/05-productos-claro-1366.png)

- **Nuevo producto:** nombre, si se vende por kg o por unidad, precio, y opcionalmente código de barras, PLU
  de la balanza.
- **Actualizar precios** (inflación): porcentaje o monto, a todos, a una categoría o a los marcados. Mirar la
  **vista previa** y aplicar (pide el PIN).
- **Importar / Exportar:** planillas de Excel. Descargar la planilla modelo para ver las columnas.

## 10. Proveedores y gastos

![Proveedores](capturas/08-proveedores-claro-1366.png)

- **Proveedores:** a quién se le compra. Lo que trae cada uno se anota en Mercadería.
- **Gastos:** alquiler, luz, sueldos, impuestos, insumos… (gastos generales, no mercadería) con su categoría y medio de pago.

![Gastos](capturas/09-gastos-claro-1366.png)

## 11. Balance

![Balance semanal](capturas/10-balance-claro-1366.png)

- **Semana** (con flechas para ver otras), **Día** o **Rango de fechas**.
- **Resultado neto** = ventas − compras − gastos. **Flujo de caja** = ventas − pagos a proveedores − gastos.
- Gráficos: ventas por día comparadas con la semana anterior, **a qué hora se vende más**, ventas por
  **categoría** (vacuno, cerdo, pollo…) y **lo más vendido**.
- **Excel** y **PDF** para guardar o mandar al contador.

## 12. Configuración (con PIN)

Datos del comercio y del ticket, color y tema, medios de pago, categorías, redondeo y límites de descuento,
balanza, facturación, respaldos y cambio de PIN.

![Configuración de la balanza](capturas/11-configuracion-balanza-claro-1366.png)

## 13. Tema claro u oscuro

Botón **Tema oscuro / Tema claro** abajo del menú. El tema por defecto se elige en Configuración › Apariencia.
