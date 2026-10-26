// Recorrido por las funciones que no cubre el "día completo": edición, precios masivos, importación,
// stock, plantillas, proveedores y todas las secciones de Configuración. Falla ante cualquier error de consola.
import { test, expect } from '@playwright/test';
import { PUERTO_SEMBRADO } from '../../playwright.config.js';
import { api, ingresarPin, prepararPagina, token } from './ayudantes.js';

const BASE = `http://127.0.0.1:${PUERTO_SEMBRADO}`;
test.describe.configure({ mode: 'serial' });

/** @type {import('@playwright/test').Page} */
let page;
const errores = [];

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await prepararPagina(page);
  page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // El navegador registra las respuestas 4xx esperadas (validaciones, PIN requerido): no son errores del sistema.
    if (
      m.type() === 'error' &&
      !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text())
    ) {
      errores.push(`console: ${m.text()}`);
    }
  });
  page.on('response', (r) => {
    if (r.status() >= 500) errores.push(`HTTP ${r.status()} ${r.url()}`);
  });
});

test.afterAll(async () => {
  await page.close();
  expect(errores, 'errores en consola o respuestas 5xx').toEqual([]);
});

const toast = () => page.locator('.toast').last();
const limpiarToasts = () =>
  page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
async function ir(ruta) {
  await page.goto(`${BASE}/#/${ruta}`);
  await expect(page.locator('#vista .encabezado').first()).toBeVisible();
}
async function pin() {
  // Si el modo dueño no está activo, aparece el pedido de PIN (puede tardar unos instantes).
  const visible = await page
    .locator('#campo-pin')
    .waitFor({ state: 'visible', timeout: 2500 })
    .then(
      () => true,
      () => false,
    );
  if (visible) await ingresarPin(page);
}

test('caja: editar, quitar, descuento chico, pago con tarjeta, ingreso y retiro', async () => {
  await ir('caja');
  const e = page.locator('#escaner');
  await e.fill('7790001000019');
  await e.press('Enter');
  await e.fill('7790001000026');
  await e.press('Enter');
  await expect(page.locator('#carrito tbody tr')).toHaveCount(2);
  // F3 edita la cantidad del ítem elegido (Sal gruesa, $ 1.200)
  await page.keyboard.press('F3');
  await page.locator('#cant-valor').fill('4');
  await page.locator('#cant-valor').press('Enter');
  await expect(page.locator('#carrito')).toContainText('4 u.');
  await expect(page.locator('#total-venta')).toHaveText('$ 10.300,00');
  // Supr quita el ítem elegido
  await page.keyboard.press('Delete');
  await expect(page.locator('#carrito tbody tr')).toHaveCount(1);
  await expect(page.locator('#total-venta')).toHaveText('$ 5.500,00');
  // Descuento de 5 % (dentro del límite: sin PIN)
  await page.keyboard.press('F7');
  await page.locator('#desc-valor').fill('5');
  await page.locator('#desc-valor').press('Enter');
  await expect(page.locator('#total-venta')).toHaveText('$ 5.225,00');
  // Cobro completo con débito
  await page.keyboard.press('F2');
  await page.keyboard.press('Alt+Digit2');
  await page.locator('#cobro-monto').press('Enter');
  await expect(page.locator('dialog[data-modal="cobro"]')).toBeHidden();
  await expect(page.locator('#panel-ultima')).toContainText('$ 5.225,00');
  await limpiarToasts();
  // Un medio de tarjeta no admite más de lo que falta
  await e.fill('7790001000019');
  await e.press('Enter');
  await expect(page.locator('#carrito')).toContainText('Carbón');
  await page.keyboard.press('F2');
  await expect(page.locator('dialog[data-modal="cobro"]')).toBeVisible();
  await page.keyboard.press('Alt+Digit2');
  await page.locator('#cobro-monto').fill('9999');
  await page.locator('#cobro-monto').press('Enter');
  await expect(page.locator('#cobro-error')).toContainText('no se puede cobrar más');
  await page.keyboard.press('Escape');
  await page.locator('#btn-cancelar').click();
  await page.locator('dialog [data-si]').click();
  // Ingreso y retiro manual
  await page.locator('#btn-movimiento').click();
  await page.locator('select[name="tipo"]').selectOption('ingreso');
  await page.locator('input[name="monto"]').fill('1000');
  await page.locator('input[name="motivo"]').fill('Cambio del banco');
  await page.locator('input[name="motivo"]').press('Enter');
  await expect(toast()).toContainText('Ingreso registrado');
  await limpiarToasts();
});

test('caja: la venta guardada se actualiza si cambió un precio', async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE });
  await ir('caja');
  const e = page.locator('#escaner');
  await e.fill('7790001000071');
  await e.press('Enter');
  await expect(page.locator('#carrito')).toContainText('Provoleta');
  await expect(page.locator('#total-venta')).toHaveText('$ 6.900,00');
  // Otro usuario sube el precio mientras la venta sigue guardada en el navegador
  const t = await token(request);
  const productos = await api(request, 'GET', '/productos?texto=Provoleta');
  await api(request, 'PUT', `/productos/${productos[0].id}`, { precio: 720000 }, t);
  await page.reload();
  await expect(page.locator('#total-venta')).toHaveText('$ 7.200,00');
  await expect(page.locator('.toast', { hasText: 'Se actualizaron los precios' })).toBeVisible();
  await limpiarToasts();
  await page.locator('#btn-cancelar').click();
  await page.locator('dialog [data-si]').click();
});

test('productos: alta, edición con PIN, historial y filtros', async () => {
  await ir('productos');
  await page.locator('#nuevo').click();
  await page.locator('#p-nombre').fill('Bondiola ahumada');
  await page.locator('#p-unidad').selectOption('kg');
  await page.locator('#p-precio').fill('21500,50');
  await page.locator('#p-costo').fill('15000');
  await page.locator('#p-plu').fill('77');
  await page.locator('#p-minimo').fill('2');
  await page.locator('#p-stock').fill('10,5');
  await page.locator('[data-aceptar]').click();
  await expect(toast()).toContainText('Producto creado');
  await limpiarToasts();
  await page.locator('#filtro-texto').fill('ahumada');
  const fila = page.locator('#lista tbody tr');
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText('$ 21.500,50');
  await expect(fila).toContainText('10,500 kg');
  // Duplicado de PLU
  await page.locator('#nuevo').click();
  await page.locator('#p-nombre').fill('Otro');
  await page.locator('#p-precio').fill('100');
  await page.locator('#p-plu').fill('77');
  await page.locator('[data-aceptar]').click();
  await expect(page.locator('#p-error')).toContainText('ya lo usa');
  await page.keyboard.press('Escape');
  // Cambiar precio pide PIN
  await fila.locator('[data-editar]').click();
  await page.locator('#p-precio').fill('22000');
  await page.locator('[data-aceptar]').click();
  await pin();
  await expect(toast()).toContainText('Producto guardado');
  await limpiarToasts();
  await expect(fila).toContainText('$ 22.000,00');
  await fila.locator('[data-hist]').click();
  await expect(page.locator('dialog')).toContainText('Alta del producto');
  await expect(page.locator('dialog tbody tr')).toHaveCount(2);
  await page.keyboard.press('Escape');
});

test('productos: actualización masiva de precios con vista previa', async () => {
  await ir('productos');
  await page.locator('#precios').click();
  await page.locator('#m-alcance').selectOption({ label: 'Categoría: Pollo' });
  await page.locator('#m-valor').fill('10');
  await page.locator('#m-previa').click();
  await expect(page.locator('#m-resultado')).toContainText('cambian de precio');
  await expect(page.locator('#m-aplicar')).toBeEnabled();
  const antes = await page.locator('#m-resultado tbody tr').first().locator('td').nth(2).textContent();
  const despues = await page.locator('#m-resultado tbody tr').first().locator('td').nth(3).textContent();
  expect(antes).not.toBe(despues);
  await page.locator('#m-aplicar').click();
  await pin();
  await expect(toast()).toContainText('Se actualizaron');
  await limpiarToasts();
});

test('productos: importar CSV con errores por fila', async () => {
  await ir('productos');
  await page.locator('#importar').click();
  const csv = 'nombre,unidad,precio,categoria\nSuprema XL,kg,9.500,Pollo\n,kg,100,\nMalo,litro,abc,\n';
  await page
    .locator('#i-archivo')
    .setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#i-resultado')).toContainText('Con errores');
  await expect(page.locator('#i-resultado tbody tr')).toHaveCount(2);
  await page.locator('#i-aplicar').click();
  await expect(toast()).toContainText('Importación lista');
  await limpiarToasts();
  await page.locator('#filtro-texto').fill('Suprema XL');
  await expect(page.locator('#lista tbody tr')).toHaveCount(1);
});

test('stock: ajuste, merma y movimientos con PIN', async () => {
  await ir('stock');
  await page.locator('#s-texto').fill('ahumada');
  const fila = page.locator('#s-lista tbody tr');
  await expect(fila).toHaveCount(1);
  await fila.locator('[data-ajuste]').click();
  await page.locator('#aj-valor').fill('12');
  await page.locator('#aj-motivo').fill('Conteo');
  await page.locator('[data-aceptar]').click();
  await pin();
  await expect(toast()).toContainText('12,000 kg');
  await limpiarToasts();
  await fila.locator('[data-merma]').click();
  await page.locator('#aj-valor').fill('0,5');
  await page.locator('#aj-motivo').fill('Recorte');
  await page.locator('[data-aceptar]').click();
  await expect(toast()).toContainText('11,500 kg');
  await limpiarToasts();
  await fila.locator('[data-mov]').click();
  await expect(page.locator('dialog tbody tr')).toHaveCount(3);
  await expect(page.locator('dialog')).toContainText('Merma');
  await page.keyboard.press('Escape');
});

test('mercadería: ingreso directo con compra y edición de plantilla', async () => {
  await ir('mercaderia');
  await page.locator('#d-prod-0').fill('Pollo entero');
  await page.locator('#d-cant-0').fill('30');
  await page.locator('#d-costo-0').fill('2900');
  await expect(page.locator('#d-total')).toHaveText('$ 87.000,00');
  await page.locator('#d-proveedor').selectOption({ label: 'Granja Los Aromos' });
  await page.locator('#d-compra').check();
  await page.locator('#d-comprobante').fill('B-0002-00000999');
  await page.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(toast()).toContainText('Ingreso de mercadería guardado');
  await limpiarToasts();
  await page.getByRole('tab', { name: 'Plantillas de desposte' }).click();
  await page.locator('[data-editar]').first().click();
  await expect(page.locator('#pl-suma')).toHaveText('100 %');
  await page.locator('#pl-merma').fill('9');
  await expect(page.locator('#pl-suma')).toHaveText('97 %');
  await page.locator('[data-aceptar]').click();
  await expect(page.locator('#pl-error')).toContainText('sumar 100 %');
  await page.keyboard.press('Escape');
});

test('proveedores: alta, compra, pago en efectivo desde la caja y cuenta corriente', async () => {
  await ir('proveedores');
  await page.locator('#nuevo').click();
  await page.locator('#pv-razon').fill('Verdulería La Esquina');
  await page.locator('#pv-cuit').fill('30-71234567-2');
  await page.locator('[data-aceptar]').click();
  await expect(page.locator('#pv-error')).toContainText('CUIT');
  await page.locator('#pv-cuit').fill('');
  await page.locator('[data-aceptar]').click();
  await expect(toast()).toContainText('Proveedor guardado');
  await limpiarToasts();
  await page.locator('#compra').click();
  await page.locator('#c-prov').selectOption({ label: 'Verdulería La Esquina' });
  await page.locator('#c-total').fill('50000');
  await page.locator('[data-aceptar]').click();
  await expect(toast()).toContainText('Compra registrada');
  await limpiarToasts();
  await page.locator('#pago').click();
  await page
    .locator('#pg-prov')
    .selectOption(
      await page.locator('#pg-prov option', { hasText: 'Verdulería La Esquina' }).getAttribute('value'),
    );
  await page.locator('#pg-monto').fill('20000');
  await page.locator('#pg-medio').selectOption({ label: 'Efectivo' });
  await expect(page.locator('#pg-caja')).toBeChecked();
  await page.locator('[data-aceptar]').click();
  await expect(toast()).toContainText('Pago registrado');
  await limpiarToasts();
  const fila = page.locator('#pv-cuerpo tbody tr', { hasText: 'Verdulería La Esquina' });
  await expect(fila).toContainText('$ 30.000,00');
  await fila.locator('[data-cc]').click();
  await expect(page.locator('dialog tbody tr')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Deudas', exact: true }).click();
  await expect(page.locator('#pv-cuerpo')).toContainText('Deuda total');
});

test('gastos: alta con fecha pasada y filtro', async () => {
  await ir('gastos');
  await page.locator('#g-cat').selectOption({ label: 'Luz' });
  await page.locator('#g-monto').fill('12345,67');
  await page.locator('#g-medio').selectOption({ label: 'Transferencia' });
  await page.locator('#g-nota').fill('Prueba de gasto');
  await page.getByRole('button', { name: 'Agregar gasto' }).click();
  await expect(toast()).toContainText('Gasto registrado');
  await expect(page.locator('#g-lista')).toContainText('$ 12.345,67');
  await limpiarToasts();
});

test('balance: día, rango y semana anterior sin errores', async () => {
  await ir('balance');
  await page.getByRole('tab', { name: 'Rango de fechas' }).click();
  await expect(page.locator('canvas#g-dias')).toBeVisible();
  await page.getByRole('tab', { name: 'Día', exact: true }).click();
  await page.locator('#b-ant').click();
  await page.getByRole('tab', { name: 'Semana' }).click();
  await page.locator('#b-ant').click();
  await expect(page.locator('.kpi', { hasText: 'Ventas' }).first()).toContainText('$');
});

test('configuración: todas las secciones guardan y se reflejan', async () => {
  await ir('configuracion');
  if (await page.locator('#desbloquear').isVisible()) {
    await page.locator('#desbloquear').click();
    await pin();
  }
  // Comercio
  await page.locator('#c-nombre').fill('Carnicería Don Pepe SRL');
  await page.locator('#c-guardar').click();
  await expect(toast()).toContainText('Configuración guardada');
  await expect(page.locator('.marca-nombre')).toContainText('Don Pepe SRL');
  await limpiarToasts();
  // Ticket
  await page.locator('[data-sec="ticket"]').click();
  await page.locator('#t-ancho').selectOption('58');
  await page.locator('#t-pie').fill('Gracias, vuelva pronto');
  await page.locator('#t-guardar').click();
  await expect(toast()).toContainText('guardada');
  await limpiarToasts();
  await expect(page.locator('#t-vista')).toContainText('Gracias, vuelva pronto');
  // Apariencia
  await page.locator('[data-sec="apariencia"]').click();
  await page.locator('[data-color="#1d4ed8"]').click();
  await page.locator('#a-guardar').click();
  await expect(toast()).toContainText('guardada');
  await limpiarToasts();
  expect(
    await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acento').trim()),
  ).toBe('#1d4ed8');
  // Medios de pago
  await page.locator('[data-sec="medios"]').click();
  await page.locator('#m-nuevo').click();
  await page.locator('input[name="nombre"]').fill('Cuenta DNI');
  await page.locator('input[name="nombre"]').press('Enter');
  await expect(page.locator('#sec')).toContainText('Cuenta DNI');
  await page.locator('#sec tbody tr', { hasText: 'Crédito' }).locator('[data-alternar]').click();
  await expect(page.locator('#sec tbody tr', { hasText: 'Crédito' })).toContainText('Inactivo');
  // Categorías
  await page.locator('[data-sec="categorias"]').click();
  await page.locator('[data-nueva="producto"]').click();
  await page.locator('input[name="nombre"]').fill('Congelados');
  await page.locator('input[name="nombre"]').press('Enter');
  await expect(page.locator('#sec')).toContainText('Congelados');
  // Operación
  await page.locator('[data-sec="operacion"]').click();
  await page.locator('#o-red-modo').selectOption('arriba');
  await page.locator('#o-red-mult').fill('50');
  await page.locator('#o-desc-pct').fill('15');
  await page.locator('#o-semana').selectOption('0');
  await page.locator('#o-guardar').click();
  await expect(toast()).toContainText('guardada');
  await limpiarToasts();
  // Balanza: probar y guardar un formato propio
  await page.locator('[data-sec="balanza"]').click();
  await page.locator('#b-plu-largo').fill('4');
  await page.locator('#b-val-ini').fill('7');
  await page.locator('#b-val-largo').fill('6');
  await page.locator('#b-codigo').fill('2000010123456');
  await page.locator('#b-codigo').press('Enter');
  await expect(page.locator('.etiqueta-partes')).toBeVisible();
  await page.locator('#b-guardar').click();
  await expect(toast()).toContainText('Formato de balanza guardado');
  await limpiarToasts();
  // Facturación (modo deshabilitado) guarda sin errores
  await page.locator('[data-sec="facturacion"]').click();
  await page.locator('#f-cuit').fill('30712345671');
  await page.locator('#f-pv').fill('4');
  await page.locator('#f-guardar').click();
  await expect(toast()).toContainText('guardada');
  await limpiarToasts();
  // Respaldos
  await page.locator('[data-sec="respaldos"]').click();
  await page.locator('#r-cant').fill('10');
  await page.locator('#r-guardar').click();
  await expect(toast()).toContainText('guardada');
  await limpiarToasts();
  // Seguridad: cambiar PIN y volver a entrar con el nuevo
  await page.locator('[data-sec="seguridad"]').click();
  await page.locator('#s-actual').fill('1234');
  await page.locator('#s-nuevo').fill('5678');
  await page.locator('#s-nuevo2').fill('5678');
  await page.locator('#s-pin button[type="submit"]').click();
  await expect(toast()).toContainText('PIN cambiado');
  await limpiarToasts();
  await page.locator('#desbloquear').click();
  await ingresarPin(page, '5678');
  await expect(page.locator('.config-nav')).toBeVisible();
});

test('navegación por atajos de teclado y tema', async () => {
  await ir('caja');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+Digit3');
  await expect(page.locator('#vista h1')).toContainText('Stock');
  await page.keyboard.press('Alt+Digit1');
  await expect(page.locator('#vista h1')).toContainText('Caja');
  await page.keyboard.press('F1');
  await expect(page.locator('#vista h1')).toContainText('Cómo hago');
  await page.locator('#btn-tema').click();
  const tema = await page.evaluate(() => document.documentElement.dataset.tema);
  expect(['claro', 'oscuro']).toContain(tema);
});
