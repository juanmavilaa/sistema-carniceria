# Instalación en la PC de la carnicería

Guía paso a paso para dejar el sistema funcionando en una PC con Windows 10 u 11.

## 1. Lo que se necesita

- PC con **Windows 10 u 11 de 64 bits**, 4 GB de RAM o más, pantalla de 1366×768 o mayor.
- Google Chrome o Microsoft Edge (Edge ya viene con Windows).
- Lector de códigos de barras USB (que funcione "como teclado").
- Impresora térmica de tickets de 58 u 80 mm con su controlador para Windows (opcional).
- **No hace falta internet ni instalar Node.js** si se usa el paquete completo (recomendado).

Consumo medido: el servidor usa unos 70 MB de RAM y nada de CPU en reposo; la ventana del sistema, unos
130 MB.

## 2. Armar el paquete (en la PC donde está el sistema)

1. En la carpeta del sistema ejecutar `npm run empaquetar`. Genera `dist\SistemaCarniceria.zip` (unos
   40 MB): trae el sistema, Node.js y todos los componentes, sin datos.
2. Copiar `SistemaCarniceria.zip` al pendrive.

## 3. Instalar en la PC del local

1. Conectar el pendrive y copiar `SistemaCarniceria.zip` al Escritorio.
2. Clic derecho sobre el archivo › **Extraer todo…** › en "Destino" escribir `C:\` › **Extraer**.
   Queda la carpeta `C:\SistemaCarniceria`. Evitar OneDrive y rutas con apóstrofos.
3. Entrar a `C:\SistemaCarniceria` y hacer doble clic en **`instalar.bat`**. Si Windows muestra "Windows
   protegió su PC", tocar **Más información › Ejecutar de todas formas**. El script:
   - detecta que el paquete trae Node.js y los componentes (no usa internet);
   - crea la carpeta `data` (base de datos, respaldos y registros) y el archivo `.env`;
   - crea en el escritorio el acceso directo **"Carnicería - Caja"**.
4. **Activar la licencia de esta PC** (lo hace quien instala, una sola vez). El sistema solo arranca en la PC
   que tiene su licencia. El generador no viaja en el paquete:
   1. Copiar `scriptsgenerar-licencia.js` desde la PC de desarrollo a `C:SistemaCarniceriascripts`.
   2. Abrir una consola en `C:SistemaCarniceria` y ejecutar `runtime
ode.exe scriptsgenerar-licencia.js`.
      Tiene que decir "Licencia creada para este equipo".
   3. Borrar `C:SistemaCarniceriascriptsgenerar-licencia.js`.

   La licencia queda en `C:ProgramDataSistemaCarnicerialicense.lock` y no se toca al actualizar el sistema.

5. Borrar el .zip del Escritorio (ya no se usa).

> **Alternativa sin paquete:** copiar la carpeta del proyecto, instalar Node.js LTS desde <https://nodejs.org/es>
> y ejecutar `instalar.bat`, que en ese caso descarga los componentes (necesita internet una vez).

> **Llevar datos de esta PC a la otra:** en la PC vieja, Configuración › Respaldos › Descargar el último
> respaldo; en la nueva, después del asistente, Configuración › Respaldos › Restaurar desde un archivo.

## 4. Primer arranque

1. Abrir el acceso directo **"Carnicería - Caja"**. Se abre una ventana sin barras de navegador.
2. Aparece el **asistente de configuración inicial**: nombre del comercio, **PIN del dueño**, medios de pago,
   categorías y cómo cargar los productos (ejemplo, planilla o vacío).
3. Anotar el PIN en un lugar seguro: se pide para configuración, anulaciones, precios, descuentos grandes,
   ajustes de stock y restauraciones.

Para que el sistema se abra solo al prender la PC, ejecutar **`iniciar-con-windows.bat`**
(se deshace con `quitar-inicio-con-windows.bat`). Para cerrarlo del todo: **`detener.bat`**.

## 5. Configurar el lector de códigos de barras

El sistema espera que el lector "escriba" el código como un teclado y termine con **Enter**.
Casi todos los lectores USB vienen así de fábrica. Para verificarlo:

1. Abrir el Bloc de notas y escanear un producto: tiene que aparecer el número completo y pasar de renglón.
2. Si no pasa de renglón, escanear en el manual del lector el código de configuración **"Suffix: CR"** o
   **"Agregar Enter"**.
3. Si aparecen letras o símbolos raros, configurar en el lector la **distribución de teclado** igual a la de
   Windows (normalmente "Español Latinoamérica"), o usar el modo "Alt+Keypad" si el lector lo tiene.
4. Para las etiquetas de la balanza, habilitar **EAN-13** con el **dígito verificador** (es lo habitual).
5. Probar en la Caja: con la caja abierta, escanear un producto. El campo de escaneo siempre tiene el foco.

## 6. Configurar la impresora térmica

1. Instalar el controlador de la impresora (lo da el fabricante) y hacer una página de prueba desde Windows.
2. En Windows › Impresoras, poner la térmica como **impresora predeterminada** y configurar el tamaño de papel
   (80 mm o 58 mm de ancho, largo continuo/"receipt").
3. En el sistema: Configuración › Ticket › **ancho del papel** (58 u 80 mm), encabezado, pie y logo.
4. Imprimir un ticket de prueba (Caja › Ventas del día › Ver › Imprimir). En el diálogo de impresión elegir
   la térmica, **Márgenes: Ninguno**, **Escala: 100 %** y desmarcar **Encabezados y pies de página**.
   Chrome recuerda estas opciones.
5. **Opcional, impresión sin diálogo:** en el archivo `.env` agregar la línea `IMPRESION_SILENCIOSA=1`. El
   ticket sale directo por la impresora predeterminada. Cerrar el sistema con `detener.bat` y volver a abrirlo.
6. Si se quiere imprimir el ticket automáticamente al cobrar: Configuración › Ticket › "Imprimir el ticket
   automáticamente al cobrar".

## 7. Respaldos

Por defecto se guardan en `data\respaldos`. Se recomienda configurar un **pendrive** o una carpeta sincronizada
en Configuración › Respaldos (ver [RESPALDOS.md](RESPALDOS.md)).

## 8. Actualizar el sistema a una versión nueva

1. Cerrar con `detener.bat`.
2. Hacer un respaldo manual (o copiar la carpeta `data` entera a un pendrive).
3. Reemplazar todos los archivos del sistema **excepto la carpeta `data` y el archivo `.env`**.
4. Ejecutar `instalar.bat` de nuevo y abrir el sistema. Las actualizaciones de la base se aplican solas.

## 9. Problemas comunes

| Problema                              | Qué hacer                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| "No está autorizado en este equipo"   | Falta la licencia (paso 3.4). Si se cambió el disco o la placa, generarla con `--reemplazar`.    |
| "No se encontró Node.js"              | Instalar Node.js LTS (paso 2) y volver a ejecutar `instalar.bat`.                                |
| La ventana dice "No se pudo conectar" | Cerrar todo, ejecutar `detener.bat` y abrir de nuevo. Revisar `data\logs`.                       |
| "El puerto ya está en uso"            | Otro programa usa el puerto 3210: cambiar `PUERTO` en `.env` (por ejemplo 3211).                 |
| El lector no agrega productos         | Ver la sección 5. Probar en el Bloc de notas.                                                    |
| El ticket sale cortado o con márgenes | Ver la sección 6: márgenes "Ninguno", escala 100 % y ancho de papel correcto.                    |
| Olvidé el PIN                         | No se puede recuperar. Restaurar un respaldo con PIN conocido o volver a cero (`npm run reset`). |
