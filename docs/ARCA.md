# Facturación electrónica ARCA (ex AFIP) — estado y cómo completarla

> **Estado:** PREPARADA, **no conectada**. No hay llamadas reales a WSAA ni a WSFEv1. Todo lo que sigue está
> pensado para quien termine la integración. **Verificar siempre contra la documentación oficial vigente**:
> los nombres de servicios, campos y valores fiscales cambian por normativa.

## Qué ya está hecho

| Parte                   | Dónde                                                                       | Detalle                                                                                            |
| ----------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Interfaz `Facturador`   | `src/facturacion/Facturador.js`                                             | `emitirComprobante`, `emitirNotaCredito`, `ultimoComprobante`, `estado`.                           |
| Deshabilitado (defecto) | `src/facturacion/FacturadorDeshabilitado.js`                                | La venta queda "no facturada"; facturar o anular una factura muestra "pendiente de configuración". |
| Simulado (tests/demo)   | `src/facturacion/FacturadorSimulado.js`                                     | CAE ficticio que empieza con `0000`, marcado **SIMULADO – SIN VALIDEZ FISCAL** en ticket y QR.     |
| Esqueleto ARCA          | `src/facturacion/FacturadorArca.js`                                         | Lanza "no configurado". TODOs `ARCA-1` a `ARCA-5` con lo que falta.                                |
| Orquestación            | `src/servicios/facturacion.js`                                              | Letra y tipo de comprobante, importes neto/IVA, receptor, cola de pendientes, notas de crédito.    |
| Modelo de datos         | tabla `comprobantes`, columnas fiscales de `ventas`                         | Ver [MODELO_DATOS.md](MODELO_DATOS.md).                                                            |
| Interfaz                | Caja › Ventas del día / Pendientes de facturar; Configuración › Facturación | Botón Facturar, estado fiscal, reintento, certificado y clave, "facturar todas".                   |
| Ticket                  | `public/js/ticket.js`                                                       | Muestra comprobante, CAE, vencimiento y QR solo si existen.                                        |

### Reglas que ya aplica el sistema

- **Monotributo → Factura C** (11) y **Nota de crédito C** (13), sin discriminar IVA.
- **Responsable inscripto → Factura A** (1) si el cliente es RI con CUIT; si no, **Factura B** (6). Notas de
  crédito A (3) / B (8). Importe neto e IVA con la alícuota configurada.
- **Factura B a consumidor final:** si el total supera el monto configurado en "identificar al cliente desde",
  se exige DNI o CUIT. **Ese monto no tiene valor por defecto: verificar el valor vigente con el contador.**
- **Anulación de una venta facturada:** primero se emite la nota de crédito a través del `Facturador`; si no se
  puede (por ejemplo, facturación deshabilitada), la venta **no** se anula y se informa el motivo.
- **Errores de comunicación:** la venta queda en estado "error" y aparece en **Pendientes de facturar** para
  reintentar. Los intentos fallidos no generan comprobantes duplicados.
- El certificado y la clave se guardan en `data/cert/` (`certificado.crt`, `clave.key`) y nunca se envían al
  navegador.

## Qué falta implementar en `FacturadorArca`

1. **WSAA (autenticación) — `ARCA-1`**
   - Armar el TRA (`loginTicketRequest`, versión 1.0) con `uniqueId`, `generationTime`, `expirationTime` y
     `service = wsfe`.
   - Firmarlo en **CMS/PKCS#7** con el certificado y la clave privada. Node no trae firma CMS: usar
     `node-forge` (agregarlo como dependencia) o invocar OpenSSL (`openssl cms -sign -nodetach -outform DER`).
   - Enviar el CMS en base64 a `LoginCms`. Homologación: `https://wsaahomo.afip.gov.ar/ws/services/LoginCms`;
     producción: `https://wsaa.afip.gov.ar/ws/services/LoginCms`.
   - Guardar `token`, `sign` y vencimiento (≈12 h) en `data/cert/ta.json` y reutilizarlos hasta que venzan.
2. **WSFEv1** (SOAP sobre HTTPS; alcanza con armar el XML a mano y hacer `fetch`).
   Homologación: `https://wswhomo.afip.gov.ar/wsfev1/service.asmx`; producción:
   `https://servicios1.afip.gov.ar/wsfev1/service.asmx`.
   - `FEDummy` para `estado()` (servidores disponibles).
   - **`FECompUltimoAutorizado` — `ARCA-2`**: último número por punto de venta y tipo.
   - **`FECAESolicitar` — `ARCA-3`**: `FeCabReq` (CantReg 1, PtoVta, CbteTipo) y `FECAEDetRequest` con
     Concepto 1 (productos), DocTipo (80 CUIT, 96 DNI, 99 consumidor final sin identificar), DocNro,
     CbteDesde = CbteHasta = último + 1, CbteFch (`yyyymmdd`), ImpTotal, ImpNeto, ImpIVA, ImpTotConc 0,
     ImpOpEx 0, ImpTrib 0, MonId `PES`, MonCotiz 1, **CondicionIVAReceptorId** (consultar los valores con
     `FEParamGetCondicionIvaReceptor`) y, para A y B, el bloque `Iva/AlicIva` (Id de alícuota: consultar con
     `FEParamGetTiposIva`). Convertir centavos a pesos con 2 decimales. Leer `Resultado`, `CAE`, `CAEFchVto`,
     `Observaciones` y `Errores`.
   - **Notas de crédito — `ARCA-4`**: igual que la factura, con `CbtesAsoc` (Tipo, PtoVta, Nro, Cuit, CbteFch)
     de la factura original.
3. **QR — `ARCA-5`**: JSON con `ver` 1, `fecha`, `cuit`, `ptoVta`, `tipoCmp`, `nroCmp`, `importe`, `moneda`,
   `ctz`, `tipoDocRec`, `nroDocRec`, `tipoCodAut` `"E"` y `codAut` (CAE), codificado en base64 y agregado a
   `https://www.afip.gob.ar/fe/qr/?p=`. Devolverlo en `qr_datos`; el ticket ya lo dibuja.
4. Elegir el facturador `arca` en `crearFacturador` ya está hecho; solo hay que implementar los métodos.

Documentación oficial: <https://www.afip.gob.ar/ws/documentacion/ws-factura-electronica.asp> (manual del
desarrollador de WSFEv1), <https://www.afip.gob.ar/ws/documentacion/wsaa.asp> y
<https://www.afip.gob.ar/fe/qr/especificaciones.asp>. Verificar que los enlaces sigan vigentes (el organismo
cambió de nombre a ARCA).

## Datos y archivos que hay que pedirle al comercio y a su contador

- CUIT, razón social, domicilio fiscal, número de Ingresos Brutos y fecha de inicio de actividades.
- **Condición frente al IVA** (Monotributo o Responsable Inscripto) y categoría.
- **Punto de venta** habilitado para facturación electrónica **por web services** (no el de "comprobantes en
  línea"). Lo da de alta el contador en "Administración de puntos de venta y domicilios".
- **Alícuotas de IVA** de los productos (solo Responsable Inscripto). Ojo: algunas carnes pueden tener
  alícuota reducida (por ejemplo 10,5 %) y otros productos 21 %. Hoy el sistema usa **una sola alícuota**
  configurable; si el contador indica alícuotas distintas por producto, hay que agregar la alícuota al producto
  (ver [PENDIENTES_MANUALES.md](PENDIENTES_MANUALES.md)).
- **Monto desde el cual la Factura B a consumidor final exige identificar al receptor** (verificar valor vigente).
- **Certificado digital** y **clave privada** (ver abajo), o la clave fiscal nivel 3 del titular para generarlos.
- Si la PC no tiene la hora sincronizada, WSAA rechaza el pedido: activar la hora automática de Windows.

## Cómo generar el certificado de homologación (pruebas)

1. Generar la clave privada y el pedido de certificado (con OpenSSL, por ejemplo el que viene con Git para
   Windows):

   ```bash
   openssl genrsa -out clave.key 2048
   openssl req -new -key clave.key -subj "/C=AR/O=Nombre del comercio/CN=carniceria/serialNumber=CUIT 20123456789" -out pedido.csr
   ```

2. Entrar a ARCA con clave fiscal y adherir el servicio **"WSASS – Autogestión Certificados Homologación"**.
3. En WSASS: **Nuevo certificado** → alias (por ejemplo `carniceria`) → pegar el contenido de `pedido.csr` →
   guardar el certificado que devuelve como `certificado.crt`.
4. En WSASS: **Crear autorización a servicio** → alias del certificado → servicio `wsfe`.
5. En el sistema: Configuración › Facturación → cargar `certificado.crt` y `clave.key`, elegir ambiente
   **Homologación**, CUIT y punto de venta.

Para **producción** el proceso es análogo pero en los servicios "Administración de Certificados Digitales"
(subir el CSR y descargar el certificado) y "Administrador de Relaciones de Clave Fiscal" (asociar el
certificado/alias al servicio de Facturación Electrónica). Lo suele hacer el contador.

## Cómo probar

1. **Hoy, sin ARCA:** Configuración › Facturación › Modo **Simulada** + punto de venta. Cobrar y facturar
   desde Ventas del día: el ticket muestra "Factura C N° …", CAE y la leyenda **SIMULADO – SIN VALIDEZ
   FISCAL**. Las pruebas automáticas cubren ambos modos (`tests/unit/facturacion.test.js` y el E2E).
2. **Con la integración implementada:** ambiente Homologación, certificado de homologación y CUIT de prueba:
   - `estado()` con `FEDummy` en verde.
   - Factura C/B a consumidor final, Factura A a un CUIT RI, nota de crédito sobre una factura.
   - Cortar internet: la venta debe quedar en "Pendientes de facturar" y facturarse al reintentar.
   - Verificar que el QR abre la página de ARCA con los datos correctos.
3. Recién después pasar a **Producción** con el certificado real.
