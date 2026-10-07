# Arquitectura

## Visión general

```mermaid
flowchart LR
  subgraph PC["PC de la carnicería (Windows)"]
    N["Chrome / Edge en modo app<br/>HTML + CSS + JS (ES modules)"] -- "fetch /api (127.0.0.1)" --> F
    subgraph S["Servidor Node.js"]
      F["Fastify<br/>rutas + esquemas"] --> SV["Servicios<br/>(lógica de negocio)"]
      SV --> R["Repositorios<br/>(SQL)"]
      SV --> FA["Facturador<br/>(deshabilitado / simulado / ARCA)"]
      SV --> BA["Parser de balanza"]
    end
    R --> DB[("SQLite<br/>data/carniceria.db (WAL)")]
    SV --> RS["Respaldos<br/>data/respaldos o pendrive"]
    F --> L["Logs<br/>data/logs"]
  end
```

- **Un solo proceso** Node.js sirve la API y los archivos estáticos, escuchando **solo en 127.0.0.1**.
- **Sin build:** el frontend es HTML/CSS/JS con módulos ES. Las librerías (Chart.js, Lucide, SheetJS, jsPDF,
  AutoTable y el generador de QR) están copiadas en `public/vendor` para funcionar sin internet
  (`npm run vendorizar` las actualiza desde `node_modules`).
- **Código compartido:** `src/compartido/` (dinero y cálculos de venta) se sirve también al navegador en
  `/compartido/`, así el carrito y el servidor calculan exactamente igual.

## Estructura de carpetas

| Carpeta             | Contenido                                                                       |
| ------------------- | ------------------------------------------------------------------------------- |
| `src/index.js`      | Punto de entrada: `.env`, logs rotativos, respaldo diario, apagado ordenado.    |
| `src/servidor.js`   | Construcción de Fastify, seguridad, manejo de errores y archivos estáticos.     |
| `src/contexto.js`   | Crea la conexión, el reloj y todos los servicios (inyección de dependencias).   |
| `src/rutas/`        | Rutas HTTP con esquemas JSON de validación (`esquemas.js` traduce los errores). |
| `src/servicios/`    | Lógica de negocio: caja, ventas, stock, mercadería, proveedores, balance, etc.  |
| `src/repositorios/` | Consultas SQL, sin lógica.                                                      |
| `src/db/`           | Conexión SQLite (WAL, claves foráneas) y migraciones versionadas automáticas.   |
| `src/facturacion/`  | Interfaz `Facturador` y sus implementaciones.                                   |
| `src/balanza/`      | Parser configurable de etiquetas EAN-13 y presets de ejemplo.                   |
| `src/compartido/`   | Funciones puras de dinero, peso, porcentajes y totales (servidor + navegador).  |
| `public/`           | Interfaz: `index.html`, `css/app.css`, `js/app.js` (router), `js/vistas/*`.     |
| `scripts/`          | `seed`, `reset`, `vendorizar`, generación del ícono.                            |
| `tests/`            | Unitarias, integración (API con `inject`), E2E con Playwright.                  |

## Capas y reglas

- **Rutas → servicios → repositorios.** Las rutas solo validan y traducen HTTP; los servicios contienen toda la
  lógica de dinero y stock; los repositorios solo SQL. Excepción deliberada: el servicio de respaldos opera
  sobre archivos de base de datos completos (`VACUUM INTO`, `integrity_check`), no sobre datos del dominio.
- **Toda operación que toca dinero o stock va en una transacción** (`db.transaction`): cobrar, anular,
  ingresos de mercadería, ajustes, pagos, gastos, cierre de caja.
- **Contexto reemplazable:** los servicios leen siempre `ctx.db`, por eso restaurar un respaldo puede cerrar
  la base y abrir la restaurada sin reiniciar el proceso. El reloj (`ctx.reloj`) también se inyecta: las
  pruebas y el `seed` simulan días y horas.
- **Errores de negocio** (`ErrorNegocio`) llevan un mensaje en lenguaje humano, un código y un estado HTTP.
  Los errores de validación de esquemas se traducen al español (`formatearErrorEsquema`).
- **Auditoría** de acciones sensibles en la tabla `auditoria` (anulaciones, precios, ajustes, configuración,
  PIN incorrecto, restauraciones, retiros…). Se consulta en Configuración › Seguridad.

## Decisiones de diseño

### Representación de valores

- **Dinero en centavos**, **peso en gramos**, **porcentajes en puntos básicos** (1 % = 100). Siempre enteros.
- Productos por kg: `precio` es por kg y las cantidades en gramos; `importe = round(precio × gramos / 1000)`.
  Productos por unidad: cantidades enteras.
- Fechas como texto local `YYYY-MM-DD HH:MM:SS` (la PC está en hora argentina): simplifica los rangos por día
  y semana sin conversiones de zona horaria.

### Seguridad local

- El servidor escucha solo en `127.0.0.1`. Además rechaza pedidos con `Host` ajeno (protección contra _DNS
  rebinding_) y los pedidos que modifican datos deben traer la cabecera `x-carniceria: 1` y un `Origin` local
  (una página web cualquiera no puede usar la API desde el navegador).
- **PIN del dueño** hasheado con `scrypt` y sal. Al ingresarlo, el servidor entrega un _token de dueño_ válido
  **5 minutos** (para no pedirlo en cada acción seguida). 5 intentos fallidos bloquean 1 minuto.
- El certificado y la clave de ARCA se guardan en `data/cert` y **nunca** se devuelven al navegador.

### Caja y ventas

- **El carrito vive en el navegador** (y se guarda en `localStorage` para sobrevivir a un refresco); el
  servidor **recalcula todo** al cobrar con los precios vigentes. La vista usa las mismas funciones de
  `src/compartido/calculos.js`.
- **Pagos:** solo el efectivo puede superar lo que falta (genera vuelto); el vuelto se descuenta del pago en
  efectivo y en la caja queda registrado solo lo efectivamente cobrado.
- **Descuento con PIN** si supera _cualquiera_ de los dos límites configurados (porcentaje o monto).
- **Anulación:** requiere PIN y una **caja abierta**; el dinero se revierte en la caja abierta (que puede no
  ser la de la venta original) y el stock se repone con movimientos de tipo "anulación".
- **Ventas suspendidas** se guardan en la base (tabla `ventas_suspendidas`), no en el navegador.
- **Stock negativo permitido** para no frenar una venta, con aviso en la caja y en la pantalla de Stock.
- **Producto genérico** (importe manual): no descuenta stock y no tiene costo.
- **Etiquetas de balanza:** si un código coincide con el patrón configurado se usa el parser, salvo que exista
  un producto con ese código exacto (gana el código común). Si la etiqueta trae peso, el importe se calcula
  con el precio del sistema; si trae importe, se cobra ese importe y el peso se calcula con el precio del
  sistema (para descontar stock). Siempre se muestra la advertencia de posible diferencia de precio.

### Mercadería y costos

- **Desposte:** los kilos de cada corte se calculan con `floor(peso × %)`; el resto del redondeo va a la merma.
  Los kilos se pueden corregir antes de confirmar; la merma es lo no asignado (no puede ser negativa).
- **Costo del desposte por valor de venta** (método del valor relativo, el habitual en carnicerías): el costo
  total de la pieza se reparte en proporción a `precio × kilos` de cada corte, así todos los cortes quedan con
  el mismo margen porcentual. Si ningún corte tiene precio, se reparte por kilo en partes iguales.
- El último costo de ingreso actualiza el costo del producto y queda en el historial de precios.

### Proveedores y gastos

- Un pago no puede superar la deuda del proveedor ni el saldo de la compra elegida (no se manejan saldos a
  favor). Decisión de simplicidad documentada.
- Pagos y gastos **en efectivo** salen de la caja abierta por defecto (casilla "Sale de la caja"). Si se
  eliminan, el dinero vuelve a la caja **solo si esa caja sigue abierta**; si ya se cerró, no se pueden
  eliminar (se corrige con un ingreso manual).

### Balance

- **Resultado neto** = ventas − compras − gastos (compras a la fecha del comprobante).
- **Flujo de caja** = ventas − pagos a proveedores − gastos.
- **Ganancia bruta estimada** = ventas − costo de lo vendido, solo para productos con costo cargado.
- La semana empieza el día configurado; la comparación es contra los 7 días anteriores.

### Respaldos

- `VACUUM INTO` genera una copia consistente aunque el sistema esté en uso. Diario (al arrancar y cada hora se
  verifica si ya hay uno del día) y en cada cierre de caja. Rotación: se conservan los últimos N (30).
- Restaurar verifica `PRAGMA integrity_check`, que sea una base de este sistema y que su versión no sea más
  nueva; antes guarda un respaldo de seguridad de la base actual.

## Ambigüedades resueltas (opción más simple para el usuario)

| Tema                                     | Decisión                                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| ¿Editar el precio de un ítem en la caja? | No: se cambia la cantidad/peso; para bajar el total se usa el descuento (queda auditado).     |
| Movimientos manuales de caja             | Siempre en efectivo.                                                                          |
| Gastos en efectivo                       | Igual que los pagos a proveedores: salen de la caja abierta salvo que se desmarque.           |
| Modo "simulado" de facturación           | Disponible en Configuración con advertencia: solo para pruebas, sin validez fiscal.           |
| Asistente y productos                    | Tres opciones: datos de ejemplo, importar planilla (abre la importación al terminar) o vacío. |
| Alícuota de IVA                          | Una sola configurable (pendiente: puede requerir alícuota por producto, ver `ARCA.md`).       |
| Cierre con medios no informados          | Se toman como contado $ 0 (la diferencia queda registrada).                                   |
| Recargar la página (F5)                  | Se bloquea F5/Ctrl+R para no perder la venta en curso; el carrito igual queda guardado.       |

## Pruebas

- **Unitarias** (`node:test`) de servicios y funciones puras, con base en memoria y reloj simulado.
- **Integración** de todas las rutas con `fastify.inject`, incluidos errores, validaciones y seguridad.
- **Integridad:** secuencias aleatorias reproducibles de operaciones; después de cada paso, la suma de
  movimientos de stock coincide con el stock y la de movimientos de caja con el esperado del arqueo.
- **Rendimiento:** 2.000 productos y 50.000 ventas sembradas; agregar un ítem y cobrar < 150 ms (p95).
- **E2E** (Playwright, Chrome instalado): día completo, accesibilidad con axe-core (claro y oscuro) y capturas
  automáticas con verificación de desbordes en 1366×768 y 1920×1080.
- Cobertura mínima exigida: 85 % de líneas y funciones en servicios, balanza, facturación y compartido.
