# Facturación electrónica ARCA (ex AFIP)

> **Estado:** IMPLEMENTADA. El sistema se autentica con ARCA (WSAA) y emite facturas y notas de crédito por el
> servicio de factura electrónica (WSFEv1). Está pensada y probada para **Monotributo: Factura C (código 11) y
> Nota de crédito C (código 13)**. Las facturas A y B (Responsable Inscripto) están programadas pero **no se
> probaron**. Verificar siempre las normas vigentes con el contador: cambian con frecuencia.

## Puesta en marcha (producción)

El certificado cargado en el sistema es de **producción** (lo emite la autoridad "Computadores"; los de pruebas
los emite "Computadores Test"). Para empezar a facturar de verdad:

1. **Autorizar el certificado para el servicio de facturación** (único paso que se hace en ARCA, con clave fiscal):
   _Administrador de Relaciones de Clave Fiscal_ › Nueva relación › Servicio: **ARCA › WebServices › Facturación
   Electrónica** › Representante: el computador fiscal (alias del certificado) › Confirmar. Mientras falte, ARCA
   responde "Computador no autorizado a acceder al servicio".
2. **Punto de venta:** debe estar dado de alta en _Administración de puntos de venta y domicilios_ con el sistema
   **"Factura Electrónica - Monotributo - Web Services"** (el que se usa en el local para "Comprobantes en línea"
   no sirve para el sistema). El del sistema es el que figura en Configuración › Facturación.
3. En el sistema: **Configuración › Facturación** › Modo **ARCA** › Ambiente **Producción** › Guardar (pide
   confirmación: desde ahí cada factura es real).
4. Tocar **"Probar conexión"**. Verifica certificado, servidores de ARCA, punto de venta, tipos de comprobante
   habilitados y el próximo número. No emite nada. Tiene que decir "Todo listo para facturar".
5. **Primera factura real:** hacerla con una venta de verdad, de poco importe, y comprobar que (a) el ticket
   muestra los datos del emisor, CAE y QR, y (b) al escanear el QR se abre la página de ARCA con el
   comprobante. Si algo está mal, se corrige con una nota de crédito (anulando la venta).

Antes de pasar a producción se puede ensayar sin validez fiscal con un certificado de **homologación** (ver más
abajo) y el ambiente Homologación.

## Qué hace el sistema

| Parte                        | Dónde                                               | Detalle                                                                                                                                                                                                                             |
| ---------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Autenticación (WSAA)         | `src/facturacion/arca/wsaa.js`, `cms.js`            | Firma el pedido con el certificado y la clave (CMS/PKCS#7 propio, sin librerías). El ticket dura unas 12 h y se guarda en `data/cert/ta-<ambiente>.json` para reutilizarlo: ARCA no entrega otro mientras el anterior siga vigente. |
| Factura electrónica (WSFEv1) | `src/facturacion/arca/wsfe.js`, `FacturadorArca.js` | Pide el último número, solicita el CAE, consulta comprobantes y tablas de ARCA. Los campos van en el orden del esquema oficial.                                                                                                     |
| QR                           | `src/facturacion/arca/qr.js`                        | JSON en base64 dentro de `https://www.afip.gob.ar/fe/qr/?p=`.                                                                                                                                                                       |
| Conexión                     | `src/facturacion/arca/red.js`                       | HTTPS solo hacia servidores de ARCA. El servidor de producción usa un cifrado antiguo que Node rechaza por defecto; se relaja únicamente para esos destinos.                                                                        |
| Reglas del sistema           | `src/servicios/facturacion.js`                      | Letra y tipo de comprobante, importes, receptor, cola de pendientes y notas de crédito.                                                                                                                                             |
| Ticket                       | `public/js/ticket.js`                               | Muestra los datos fiscales del emisor, el comprobante, el receptor, el CAE y el QR (impresión y PDF).                                                                                                                               |

## Normas que aplica

- **Monotributo → Factura C / Nota de crédito C**, sin discriminar IVA (neto = total, IVA 0).
- **Condición frente al IVA del receptor** (`CondicionIVAReceptorId`, RG 5616/2024): se envía siempre.
  Consumidor final = 5, Monotributo = 6, Responsable Inscripto = 1, Exento = 4. ARCA anunció el rechazo
  automático de los pedidos que no lo informen a partir del 1/12/2026.
- **Receptor:** consumidor final sin identificar = tipo de documento 99 y número 0; DNI = 96; CUIT = 80.
- **Identificación del consumidor final:** desde **$ 10.000.000** el comprobante debe identificar al comprador
  (DNI, CUIL/CUIT o pasaporte; RG 5700/2025, mantenido por la RG 5824/2026). Configurable en
  Configuración › Facturación; vacío usa ese valor. **Confirmar con el contador** si cambió.
- **Contenido del comprobante** (RG 1415): razón social, CUIT, domicilio, Ingresos Brutos, inicio de
  actividades y condición frente al IVA ("Responsable Monotributo") del emisor; tipo y código del comprobante
  ("FACTURA C Cód. 011"), "ORIGINAL", punto de venta y número, fecha, datos del receptor o "A CONSUMIDOR FINAL",
  CAE con su vencimiento y QR.
- **Transparencia fiscal al consumidor (Ley 27.743, RG 5614):** según la información consultada, los
  monotributistas como emisores no están alcanzados. **Confirmarlo con el contador**.
- **Anular una venta facturada:** primero se emite la nota de crédito; si ARCA no la autoriza, la venta **no** se
  anula y se informa el motivo.

## Qué se factura solo

- **Toda venta con algún pago que no sea en efectivo** (tarjeta, transferencia, QR…) se factura sola al cobrar,
  como consumidor final y sin pedir datos. Si el pago es mixto (por ejemplo débito y efectivo), se factura por el total.
- **Las ventas 100 % en efectivo no** se facturan solas. Se pueden facturar a mano (Caja › Ventas del día › Ver ›
  Facturar) o activar en Configuración › Facturación la casilla "Facturar también las ventas en efectivo".
- Si no se puede facturar en el momento (sin internet, o un monto que exige identificar al cliente), la venta se
  cobra igual y queda en "Pendientes de facturar" o se avisa para hacerla a mano con los datos del cliente.

## Qué pasa si falla algo

- **Sin internet o ARCA caído:** la venta se cobra igual y queda en "Pendientes de facturar" (Caja). Se reintenta
  con el botón.
- **Se corta la conexión justo al emitir:** no se sabe si ARCA llegó a autorizar. El sistema lo anota y, antes de
  emitir otro, lo consulta; si ya estaba autorizado, lo recupera. **No se duplican facturas.**
- **ARCA rechaza el comprobante:** el motivo (con su código) queda en la venta. Los rechazos por datos (por
  ejemplo un DNI inválido) hay que corregirlos antes de reintentar.
- **"La hora no coincide":** activar la hora automática de Windows.
- **Dos ventas a la vez:** las emisiones se hacen de a una, para no repetir número.

## Homologación (pruebas sin validez fiscal)

Requiere un certificado distinto al de producción:

1. Generar la clave privada y el pedido de certificado:

   ```bash
   openssl genrsa -out clave.key 2048
   openssl req -new -key clave.key -subj "/C=AR/O=Nombre del comercio/CN=carniceria/serialNumber=CUIT 20123456789" -out pedido.csr
   ```

2. En ARCA, adherir el servicio **"WSASS – Autogestión Certificados Homologación"**.
3. En WSASS: **Nuevo certificado** → alias → pegar el contenido de `pedido.csr` → guardar el certificado
   devuelto como `certificado.crt`.
4. En WSASS: **Crear autorización a servicio** → alias del certificado → servicio `wsfe`.
5. En el sistema: cargar `certificado.crt` y `clave.key`, ambiente **Homologación**, modo **ARCA**.

También existe el modo **Simulada** (Configuración › Facturación), que genera comprobantes ficticios marcados
"SIN VALIDEZ FISCAL" y sirve para ensayar el flujo sin conexión. Nunca dejarlo activo en producción.

## Documentación oficial

- Manual del desarrollador WSFEv1: <https://www.afip.gob.ar/ws/documentacion/ws-factura-electronica.asp>
  (también en arca.gob.ar).
- WSAA: <https://www.afip.gob.ar/ws/documentacion/wsaa.asp>
- QR: <https://www.afip.gob.ar/fe/qr/>

## Responsable Inscripto (Factura A y B)

El sistema trae lista la facturación como Responsable Inscripto. **Mientras no se active, factura como Monotributista (Factura C) exactamente igual que antes.**

- **Dos puntos de venta:** `punto_venta` (Monotributo, Factura C) y `punto_venta_ri` (Responsable Inscripto, A y B). En ARCA el de RI figura como "CAE - Ri Iva".
- **Activación:** Configuración › Facturación › "Revisar si está todo listo" › "Activar Responsable Inscripto". Comprueba modo ARCA y ambiente producción, datos del emisor, certificado, conexión, reloj, y que el PV de RI exista en FEParamGetPtosVenta y esté habilitado para los tipos 1, 6, 3 y 8 (consultas de solo lectura). Hace un respaldo, pide doble confirmación y registra quién y cuándo. `scripts/preparar-ri.js` deja cargado el PV y hace esas comprobaciones sin activar nada.
- **Letra:** consumidor final, exento o no alcanzado → B (DocTipo 99, DocNro 0 si no se identifica; desde $ 10.000.000 hay que identificarlo, configurable). Responsable Inscripto o Monotributista con CUIT válido → A.
- **CondicionIVAReceptorId (RG 5616):** se envía en todos los comprobantes (también en la Factura C). Su número sale de FEParamGetCondicionIvaReceptor por clase de comprobante, se guarda en `data/cert/parametros-<ambiente>.json` y se renueva cada 24 h; nunca está escrito en el código.
- **IVA:** cada producto tiene `alicuota_iva` (ids de FEParamGetTiposIva: 3 = 0 %, 4 = 10,5 %, 5 = 21 %, 6 = 27 %, 8 = 5 %, 9 = 2,5 %; además 1 = no gravado y 2 = exento, que van en ImpTotConc / ImpOpEx) e `iva_confirmado`. Los precios cargados son finales: neto = round(total / (1 + a), 2), IVA = total − neto, por alícuota; los descuentos se prorratean y ImpTotal cierra al centavo.
- **Notas de crédito A y B** con CbtesAsoc, totales o parciales por ítems. Una Factura C anterior al cambio no admite nota de crédito desde el sistema.
- **Emisión:** una sola emisión a la vez, numeración con FECompUltimoAutorizado, ante un corte se consulta FECompConsultar antes de reintentar (no duplica), las ventas sin CAE quedan pendientes y se reintentan solas (espera de 1, 2, 4… hasta 30 minutos). Los comprobantes autorizados no se pueden borrar de la base.
- **Reportes:** Balance y cierre de caja muestran neto / IVA / total por tipo con las notas de crédito restando; Libro IVA Ventas mensual en CSV y Excel (sin comprobantes de homologación ni simulados).
- **Pruebas:** `npm test` (ARCA simulado, sin red); `npm run test:homologacion` (necesita certificado de homologación).
