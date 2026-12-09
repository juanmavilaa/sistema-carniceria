# Pendientes que requieren intervención humana

Solo lo que **no** se puede resolver sin información del comercio, de su contador o del hardware real.
Todo lo demás está implementado y probado.

## 1. Facturación electrónica ARCA

- **Datos del comercio:** CUIT, razón social, domicilio fiscal, Ingresos Brutos, inicio de actividades,
  condición frente al IVA.
- **Punto de venta** habilitado para facturación electrónica por web services (lo crea el contador).
- **Certificado digital y clave privada** (homologación para probar; producción para operar). Ver
  [ARCA.md](ARCA.md#cómo-generar-el-certificado-de-homologación-pruebas).
- **La conexión con ARCA ya está implementada** (ver [ARCA.md](ARCA.md)). Falta lo que se hace en ARCA: autorizar el
  certificado para el servicio de Facturación Electrónica (Administrador de Relaciones de Clave Fiscal) y confirmar
  que el punto de venta esté habilitado para web services. Después, "Probar conexión" y una primera factura real
  de poco importe, verificando el QR.
- **Verificar con el contador:**
  - el monto desde el cual hay que identificar al consumidor final (el sistema usa $ 10.000.000 si no se carga otro);
  - que el régimen de transparencia fiscal (Ley 27.743) no alcance al Monotributo como emisor;
  - las **alícuotas de IVA** (solo Responsable Inscripto, facturas A/B sin probar). El sistema usa una sola alícuota
    configurable; si los productos tienen alícuotas distintas (por ejemplo algunas carnes al 10,5 %), hay que
    agregar la alícuota por producto antes de facturar como RI.
- Verificar que los enlaces a la documentación oficial sigan vigentes (cambio de nombre AFIP → ARCA).

## 2. Balanza Creta

- **Relevar el formato de etiqueta** con etiquetas reales impresas por la balanza del local (prefijo,
  posición y largo del PLU y del peso/importe, decimales, dígito verificador). Ver [BALANZA.md](BALANZA.md).
- Cargar el formato en Configuración › Balanza y probarlo con "Probar etiqueta".
- Hacer coincidir los **PLU** de la balanza con los de los productos del sistema.
- Completar el preset "Creta" en `src/balanza/presets.js` y marcarlo como verificado.

## 3. Hardware del local

- Probar el **lector de códigos** real (modo teclado, sufijo Enter, EAN-13) — ver [INSTALACION.md](INSTALACION.md).
- Probar la **impresora térmica** real (controlador, ancho 58/80 mm, márgenes, logo).

## 4. Datos del negocio

- Lista real de **productos y precios** (se puede importar desde Excel con la planilla modelo).
- **Porcentajes reales de desposte** de las piezas que compra (media res, cerdo, pollo).
- Definir el **PIN del dueño** (no usar el `1234` de los datos de ejemplo).
- Elegir el destino de los **respaldos** (pendrive o carpeta en la nube).

## 5. Instalación

- La PC necesita **internet una sola vez** durante `instalar.bat` (descarga de componentes, incluido el
  módulo de SQLite, que ya incluye su versión para Windows: no hace falta compilador ni Visual Studio). Si el local no tiene internet, preparar la carpeta (con `node_modules`) en otra PC
  con Windows y la misma versión de Node.js, y copiarla completa.
- Validar en la PC real con Windows 10/11 (las pruebas automáticas se corrieron en Windows 11 con Chrome).
