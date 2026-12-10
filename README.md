# Sistema de caja y stock para carnicería

Sistema de gestión para **una carnicería de barrio** (un local, una caja). Corre 100 % local en una PC con
Windows 10/11, sin internet, y está pensado para usarse mientras se atiende: rápido, cómodo con teclado y
lector de códigos de barras, y con letra grande.

![Caja](docs/capturas/02-caja-claro-1366.png)

## Qué hace

- **Caja:** apertura con fondo, venta rápida con lector (códigos comunes y etiquetas de balanza), búsqueda por
  nombre, importe manual, descuentos (con PIN si superan el límite), pagos mixtos con vuelto, ventas
  suspendidas, anulaciones con PIN, ingresos/retiros, cierre con arqueo por medio de pago y ticket térmico
  (58/80 mm) o PDF.
- **Productos:** alta y edición, importación/exportación Excel/CSV con errores por fila, actualización
  masiva de precios con vista previa y redondeo, historial de precios.
- **Stock y mercadería:** stock en kg o unidades, movimientos, alertas, ajustes y mermas con PIN, ingreso
  directo e ingreso por **desposte** con plantillas (media res, cerdo, pollo…).
- **Proveedores y gastos:** compras, pagos totales o parciales, cuenta corriente, deudas y gastos por
  categoría.
- **Balance:** por semana (con comparación), día o rango; ventas por medio de pago, ranking, kilos
  vendidos, gráficos y exportación a Excel y PDF.
- **Respaldos** automáticos diarios y al cerrar la caja, con restauración verificada.
- **Preparado (no conectado todavía):** facturación electrónica ARCA y etiquetas de la balanza Creta. Ver
  [docs/ARCA.md](docs/ARCA.md) y [docs/BALANZA.md](docs/BALANZA.md).

## Requisitos

- Windows 10 u 11 (también funciona en Linux/macOS para desarrollo).
- [Node.js](https://nodejs.org/es) LTS 22 o más nuevo.
- Google Chrome o Microsoft Edge.
- Internet **solo** para la instalación inicial (descarga de componentes).

## Instalación en la PC del local

**Con pendrive (recomendado):** `npm run empaquetar` genera `dist/SistemaCarniceria.zip` con todo incluido
(también Node.js); en la otra PC se descomprime en `C:\` y se ejecuta `instalar.bat`. No necesita internet.

Ver la guía paso a paso en [docs/INSTALACION.md](docs/INSTALACION.md). En resumen:

1. Instalar Node.js LTS.
2. Copiar la carpeta del sistema (por ejemplo a `C:\Carniceria`).
3. Ejecutar `instalar.bat` (crea el acceso directo en el escritorio).
4. Abrir con el acceso directo **Carnicería - Caja** (o `iniciar.bat`). La primera vez aparece el asistente.

| Script                          | Qué hace                                                                  |
| ------------------------------- | ------------------------------------------------------------------------- |
| `instalar.bat`                  | Verifica Node.js, instala dependencias, crea `data/` y el acceso directo. |
| `iniciar.bat`                   | Levanta el servidor en segundo plano y abre Chrome/Edge en modo app.      |
| `detener.bat`                   | Cierra el servidor de forma ordenada.                                     |
| `iniciar-con-windows.bat`       | Hace que el sistema se abra solo al prender la PC.                        |
| `quitar-inicio-con-windows.bat` | Desactiva lo anterior.                                                    |

## Desarrollo

**Licencia (una vez por computadora).** El sistema solo arranca en un equipo con licencia. La clave secreta
`src/licencia/clave.js` no está en el repositorio: pedila a quien la tiene por un canal privado y copiala en esa
ruta. Después ejecutá `npm run generate-license` (Windows, macOS o Linux). La licencia queda fuera del proyecto
(`C:\ProgramData\SistemaCarniceria` en Windows, `~/.sistema-carniceria` en macOS y Linux).

```bash
npm install          # dependencias (incluye las de desarrollo y pruebas)
npm run dev          # servidor con recarga automática en http://127.0.0.1:3210
npm run seed         # carga datos de ejemplo realistas (PIN 1234)
npm run reset        # vuelve a cero (guarda antes un respaldo)
npm run lint         # ESLint + Prettier
npm run formatear    # corrige el formato
npm test             # unitarias e integración (rápido)
npm run test:completo # lint + unitarias con cobertura + E2E
npm run test:unit    # unitarias e integración con cobertura (mínimo 85 %)
npm run test:e2e     # Playwright: día completo, accesibilidad y capturas
npm run vendorizar   # vuelve a copiar las librerías del navegador a public/vendor
npm run empaquetar   # arma dist/SistemaCarniceria.zip para instalar en otra PC con un pendrive
```

Las pruebas E2E usan el Chrome instalado (`channel: 'chrome'`). Para usar otro navegador:
`PLAYWRIGHT_CHANNEL=msedge npm run test:e2e`.

Configuración por `.env` (copiar de `.env.example`): `PUERTO` (por defecto 3210), `DATA_DIR` (por defecto
`./data`) e `IMPRESION_SILENCIOSA=1` para imprimir el ticket sin diálogo. Todo lo demás se configura desde la
pantalla **Configuración**.

## Documentación

- [Instalación](docs/INSTALACION.md) · [Manual del usuario](docs/MANUAL_USUARIO.md)
- [Arquitectura](docs/ARQUITECTURA.md) · [Modelo de datos](docs/MODELO_DATOS.md)
- [Facturación ARCA](docs/ARCA.md) · [Balanza](docs/BALANZA.md) · [Respaldos](docs/RESPALDOS.md)
- [Checklist de producción](docs/CHECKLIST_PRODUCCION.md) · [Pendientes manuales](docs/PENDIENTES_MANUALES.md)
- [Cambios](docs/CHANGELOG.md)
