# Manual del usuario

Este manual explica lo que se hace todos los días. Dentro del sistema, el botón **?** de cada pantalla
muestra una ayuda corta, y la pantalla **¿Cómo hago…?** (tecla **F1**) tiene las respuestas a las dudas más
comunes.

> Para moverse rápido: **Alt+1** Caja · **Alt+2** Productos · **Alt+3** Stock · **Alt+4** Mercadería ·
> **Alt+5** Proveedores · **Alt+6** Gastos · **Alt+7** Balance · **Alt+8** Configuración.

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
3. Para pagar con tarjeta, transferencia o QR: elegir el medio (**Alt+2**, **Alt+3**…) y Enter.
4. **Pago mixto:** elegir el primer medio, escribir el monto y Enter; el resto queda en efectivo: escribir lo
   que entregó y Enter.
5. Después del cobro se puede **imprimir el ticket** o bajarlo en PDF (también **Ctrl+P** reimprime el último).

## 4. Dejar una venta en espera

- **F8** suspende la venta (se le puede poner un nombre, por ejemplo "Señora de rojo").
- **F9** muestra las ventas suspendidas para retomarlas.

## 5. Anular una venta

1. **Caja › Ventas del día** › **Ver** en la venta.
2. **Anular**, escribir el motivo e ingresar el PIN.
3. El stock vuelve y la plata se descuenta de la caja abierta.

![Ventas del día](capturas/04-ventas-del-dia-claro-1366.png)

## 6. Sacar o poner plata en la caja

**Caja › Ingreso / retiro**: elegir el tipo, el monto y el motivo (por ejemplo "Retiro para el banco").

## 7. Cerrar la caja

1. **Caja › Cerrar caja**.
2. Contar el efectivo y anotarlo. Revisar los totales de débito, crédito, transferencias y QR.
3. El sistema muestra la **diferencia** y, al confirmar, hace un **respaldo automático**.
4. Se puede imprimir el resumen del cierre.

## 8. Cargar mercadería

![Desposte de media res](capturas/07-mercaderia-desposte-claro-1366.png)

- **Ingreso directo:** productos sueltos (cajones de pollo, carbón…): producto, cantidad y costo.
- **Desposte:** para una media res o pieza entera: elegir la plantilla, escribir el peso total y el costo,
  **Calcular cortes**, corregir los kilos con lo que realmente salió y **Confirmar**.
- Marcar **Registrar también la compra** para que quede la deuda con el proveedor.

## 9. Productos y precios

![Productos](capturas/05-productos-claro-1366.png)

- **Nuevo producto:** nombre, si se vende por kg o por unidad, precio, y opcionalmente código de barras, PLU
  de la balanza y stock mínimo.
- **Actualizar precios** (inflación): porcentaje o monto, a todos, a una categoría o a los marcados. Mirar la
  **vista previa** y aplicar (pide el PIN).
- **Importar / Exportar:** planillas de Excel. Descargar la planilla modelo para ver las columnas.

## 10. Stock

![Stock](capturas/06-stock-claro-1366.png)

- Las alertas muestran lo que está por debajo del mínimo o en negativo (el número aparece también en el menú).
- **Ajustar:** cuando se cuenta y no coincide. **Merma:** lo que se tira o se pierde. Ambos piden el PIN.
- **Movimientos:** todo lo que entró y salió de cada producto.

## 11. Proveedores y gastos

![Proveedores](capturas/08-proveedores-claro-1366.png)

- **Registrar compra:** factura o remito del proveedor.
- **Registrar pago:** puede ser parcial; si es en efectivo con la caja abierta, sale de la caja.
- **Cuenta corriente:** todo lo comprado y pagado con su saldo.
- **Gastos:** alquiler, luz, sueldos, impuestos, insumos… con su categoría y medio de pago.

![Gastos](capturas/09-gastos-claro-1366.png)

## 12. Balance

![Balance semanal](capturas/10-balance-claro-1366.png)

- **Semana** (con flechas para ver otras), **Día** o **Rango de fechas**.
- **Resultado neto** = ventas − compras − gastos. **Flujo de caja** = ventas − pagos a proveedores − gastos.
- **Excel** y **PDF** para guardar o mandar al contador.

## 13. Configuración (con PIN)

Datos del comercio y del ticket, color y tema, medios de pago, categorías, redondeo y límites de descuento,
balanza, facturación, respaldos y cambio de PIN.

![Configuración de la balanza](capturas/11-configuracion-balanza-claro-1366.png)

## 14. Tema claro u oscuro

Botón **Tema oscuro / Tema claro** abajo del menú. El tema por defecto se elige en Configuración › Apariencia.
