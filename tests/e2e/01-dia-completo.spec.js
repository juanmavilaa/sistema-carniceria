// Simula un día completo de trabajo en la carnicería, de punta a punta, usando la interfaz.
import { test, expect } from '@playwright/test';
import { api, centavos, ingresarPin, irA, prepararPagina } from './ayudantes.js';

test.describe.configure({ mode: 'serial' });

/** @type {import('@playwright/test').Page} */
let page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await prepararPagina(page);
});

test.afterAll(async () => {
  await page.close();
});

const toast = () => page.locator('.toast').last();

async function desbloquearConfiguracion() {
  await expect(page.locator('#desbloquear, .config-nav').first()).toBeVisible();
  if (await page.locator('#desbloquear').isVisible()) {
    await page.locator('#desbloquear').click();
    await ingresarPin(page);
  }
  await expect(page.locator('.config-nav')).toBeVisible();
}

async function cerrarToasts() {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
}

test('1. asistente inicial', async () => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '¡Bienvenido!' })).toBeVisible();
  await page.locator('#a-siguiente').click();
  await expect(page.locator('#error-asistente')).toContainText('nombre del comercio');
  await page.locator('#a-nombre').fill('Carnicería Don Pepe');
  await page.locator('#a-direccion').fill('Av. Siempreviva 742');
  await page.locator('#a-siguiente').click();
  await page.locator('#a-pin').fill('1234');
  await page.locator('#a-pin2').fill('1235');
  await page.locator('#a-siguiente').click();
  await expect(page.locator('#error-asistente')).toContainText('no coinciden');
  await page.locator('#a-pin2').fill('1234');
  await page.locator('#a-siguiente').click();
  await expect(page.getByText('Paso 3 de 5')).toBeVisible();
  await page.locator('#a-siguiente').click();
  await page.locator('#a-cat-g').fill('Bolsas');
  await page.locator('#a-cat-g').press('Enter');
  await expect(page.locator('.chip', { hasText: 'Bolsas' })).toBeVisible();
  await page.locator('#a-siguiente').click();
  await expect(page.getByText('Paso 5 de 5')).toBeVisible();
  await page.locator('[data-ejemplo="si"]').click();
  await page.locator('#a-siguiente').click();
  await expect(page.getByRole('heading', { name: 'Caja', exact: true })).toBeVisible();
  await expect(page.locator('.marca-nombre')).toHaveText('Carnicería Don Pepe');
});

test('2. apertura de caja', async () => {
  await expect(page.getByText('La caja está cerrada')).toBeVisible();
  await page.locator('#fondo').fill('20000');
  await page.locator('#fondo').press('Enter');
  await expect(page.locator('#escaner')).toBeFocused();
  await expect(page.locator('.estado-caja')).toContainText('Abierta desde');
});

test('3. venta por escaneo, balanza, búsqueda y genérico con pago mixto', async () => {
  const escaner = page.locator('#escaner');
  // Etiqueta de balanza (preset de ejemplo): PLU 1 = Asado de tira ($13.900/kg), 1,234 kg
  await escaner.fill('2000001012345');
  await escaner.press('Enter');
  await expect(page.locator('#carrito')).toContainText('Asado de tira');
  await expect(page.locator('#carrito')).toContainText('1,234 kg');
  await expect(page.locator('#panel-avisos')).toContainText('precio del sistema');
  // Código de barras común (Carbón 4 kg, $5.500)
  await escaner.fill('7790001000019');
  await escaner.press('Enter');
  await expect(page.locator('#carrito')).toContainText('Carbón 4 kg');
  // Código desconocido: aviso de error
  await escaner.fill('7799999999998');
  await escaner.press('Enter');
  await expect(toast()).toContainText('No hay ningún producto con el código');
  await cerrarToasts();
  // Búsqueda por nombre escribiendo en el campo de escaneo
  await escaner.fill('vacio');
  await escaner.press('Enter');
  await expect(page.locator('#resultados li[role="option"]').first()).toContainText('Vacío');
  await page.locator('#buscar-texto').press('Enter');
  await page.locator('#cant-valor').fill('1,5');
  await expect(page.locator('#cant-resultado')).toHaveText('$ 23.850,00');
  await page.locator('#cant-valor').press('Enter');
  await expect(page.locator('#carrito')).toContainText('Vacío');
  // Producto genérico con importe manual (F6)
  await page.keyboard.press('F6');
  await page.locator('input[name="importe"]').fill('500');
  await page.locator('input[name="importe"]').press('Enter');
  await expect(page.locator('#carrito')).toContainText('Varios');
  // Editar el último ítem con F3 y volver al valor
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#escaner')).toBeFocused();
  // Total: 17.152,60 + 5.500 + 23.850 + 500 = 47.002,60
  await expect(page.locator('#total-venta')).toHaveText('$ 47.002,60');

  // Cobro: débito 10.000 + efectivo 40.000 → vuelto 2.997,40
  await page.keyboard.press('F2');
  await expect(page.locator('dialog[data-modal="cobro"]')).toBeVisible();
  await page.keyboard.press('Alt+Digit2');
  await expect(page.locator('#cobro-etq')).toContainText('Débito');
  await page.locator('#cobro-monto').fill('10000');
  await page.locator('#cobro-monto').press('Enter');
  await expect(page.locator('#cobro-pagos')).toContainText('Débito');
  await expect(page.locator('#cobro-monto')).toHaveValue('37002,60');
  await page.locator('#cobro-monto').fill('40000');
  await expect(page.locator('#cobro-falta-etq')).toHaveText('Vuelto');
  await expect(page.locator('#cobro-falta')).toHaveText('$ 2.997,40');
  await page.locator('#cobro-monto').press('Enter');
  await expect(page.locator('dialog[data-modal="cobro"]')).toBeHidden();
  await expect(page.locator('#panel-ultima')).toContainText('$ 2.997,40');
  await expect(page.locator('#carrito')).toContainText('Venta vacía');
  // Reimprimir ticket
  await page.locator('#btn-reimprimir').click();
  expect(await page.evaluate(() => window.__impresiones)).toBe(1);
  // Ticket en PDF
  const descarga = page.waitForEvent('download');
  await page.locator('#btn-pdf').click();
  expect((await descarga).suggestedFilename()).toMatch(/^ticket-venta-1\.pdf$/);
  await cerrarToasts();
});

test('4. descuento grande con PIN, venta suspendida y retomada', async () => {
  const escaner = page.locator('#escaner');
  await escaner.fill('3*7790001000019');
  await escaner.press('Enter');
  await expect(page.locator('#carrito')).toContainText('3 u.');
  await page.keyboard.press('F8');
  await page.locator('input[name="descripcion"]').fill('Señora de rojo');
  await page.locator('input[name="descripcion"]').press('Enter');
  await expect(page.locator('#carrito')).toContainText('Venta vacía');
  await expect(page.locator('#btn-retomar .insignia')).toHaveText('1');
  // Mientras tanto, otra venta con descuento del 20 % (requiere PIN)
  await escaner.fill('7790001000026');
  await escaner.press('Enter');
  await expect(page.locator('#carrito')).toContainText('Sal gruesa');
  await page.keyboard.press('F7');
  await page.locator('#desc-valor').fill('20');
  await expect(page.locator('#desc-pin')).toContainText('PIN');
  await page.locator('#desc-valor').press('Enter');
  await expect(page.locator('#total-venta')).toHaveText('$ 960,00');
  await page.keyboard.press('F2');
  await page.locator('#cobro-monto').press('Enter');
  await ingresarPin(page);
  await expect(page.locator('dialog[data-modal="cobro"]')).toBeHidden();
  await cerrarToasts();
  // Retomar la suspendida
  await page.keyboard.press('F9');
  await page.locator('[data-retomar]').first().click();
  await expect(page.locator('#carrito')).toContainText('Carbón 4 kg');
  await expect(page.locator('#total-venta')).toHaveText('$ 16.500,00');
  await page.keyboard.press('F2');
  await page.locator('#cobro-monto').press('Enter');
  await expect(page.locator('dialog[data-modal="cobro"]')).toBeHidden();
  await cerrarToasts();
});

test('5. anulación con PIN y facturación deshabilitada', async () => {
  await page.getByRole('tab', { name: 'Ventas del día' }).click();
  const filas = page.locator('#contenido-caja tbody tr');
  await expect(filas).toHaveCount(3);
  // La más reciente es la del carbón retomado ($16.500)
  await filas.first().locator('[data-ver]').click();
  await page.locator('#v-facturar').click();
  await page.locator('[data-aceptar]').click();
  await expect(toast()).toContainText('pendiente de configuración');
  await cerrarToasts();
  await filas.first().locator('[data-ver]').click();
  await page.locator('#v-anular').click();
  await page.locator('input[name="motivo"]').fill('El cliente se arrepintió');
  await page.locator('input[name="motivo"]').press('Enter');
  await expect(page.locator('#contenido-caja tbody tr').first()).toContainText('Anulada');
  await cerrarToasts();
});

test('6. ingreso de mercadería por desposte', async () => {
  await irA(page, 'mercaderia');
  await page.getByRole('tab', { name: 'Desposte', exact: true }).click();
  await page.locator('#dp-plantilla').selectOption({ label: 'Media res' });
  await page.locator('#dp-peso').fill('110');
  await page.locator('#dp-costo').fill('450000');
  await page.getByRole('button', { name: 'Calcular cortes' }).click();
  await expect(page.locator('#dp-resultado tbody tr').first()).toContainText('Asado de tira');
  // Ajuste manual de un corte
  await page.locator('#dp-c-0').fill('14');
  await expect(page.locator('#dp-merma')).not.toHaveText('—');
  await page.locator('#dp-confirmar').click();
  await expect(toast()).toContainText('Desposte guardado');
  await cerrarToasts();
  await page.getByRole('tab', { name: 'Historial', exact: true }).click();
  await expect(page.locator('#m-cuerpo tbody tr').first()).toContainText('Desposte Media res');
});

test('7. compra y pago parcial a proveedor', async () => {
  await irA(page, 'proveedores');
  await page.locator('#compra').click();
  await page.locator('#c-nro').fill('A-0001-00001234');
  await page.locator('#c-total').fill('100000');
  await page.locator('[data-aceptar]').click();
  await expect(toast()).toContainText('Compra registrada');
  await cerrarToasts();
  await page.locator('#pago').click();
  await page.locator('#pg-monto').fill('40000');
  await page.locator('#pg-medio').selectOption({ label: 'Transferencia' });
  await page.locator('[data-aceptar]').click();
  await expect(toast()).toContainText('Pago registrado');
  await cerrarToasts();
  await expect(page.locator('.kpi', { hasText: 'Deuda total' })).toContainText('$ 60.000,00');
  await page.locator('[data-cc]').first().click();
  await expect(page.locator('dialog')).toContainText('Cuenta corriente');
  await page.keyboard.press('Escape');
});

test('8. gasto en efectivo desde la caja', async () => {
  await irA(page, 'gastos');
  await page.locator('#g-monto').fill('15000');
  await page.locator('#g-nota').fill('Bolsas y papel');
  await page.getByRole('button', { name: 'Agregar gasto' }).click();
  await expect(toast()).toContainText('Gasto registrado');
  await expect(page.locator('#g-lista')).toContainText('Bolsas y papel');
  await cerrarToasts();
});

test('9. cierre de caja con arqueo', async () => {
  await irA(page, 'caja');
  await page.locator('#btn-cerrar-caja').click();
  const dialogo = page.locator('dialog[data-modal="cierre"]');
  for (const entrada of await dialogo.locator('[data-contado]').all()) {
    const esperado = await entrada.getAttribute('data-esperado');
    const valor = (Number(esperado) / 100).toFixed(2).replace('.', ',');
    await entrada.fill(valor);
  }
  await expect(dialogo.locator('#total-dif')).toHaveText('$ 0,00');
  // Efectivo esperado: 20.000 fondo + 37.002,60 + 960 + 16.500 − 16.500 (anulada) − 15.000 gasto
  const efectivo = await dialogo.locator('[data-contado]').first().getAttribute('data-esperado');
  expect(Number(efectivo)).toBe(2000000 + 3700260 + 96000 + 1650000 - 1650000 - 1500000);
  await dialogo.locator('[data-aceptar]').click();
  await expect(page.locator('dialog')).toContainText('sin diferencias');
  await expect(page.locator('dialog')).toContainText('respaldo automático');
  await page.locator('#imp-cierre').click();
  expect(await page.evaluate(() => window.__impresiones)).toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByText('La caja está cerrada')).toBeVisible();
});

test('10. el balance cuadra con lo operado', async ({ request }) => {
  await irA(page, 'balance');
  await page.getByRole('tab', { name: 'Día', exact: true }).click();
  // Ventas vigentes: 47.002,60 + 960 = 47.962,60 (la de 16.500 se anuló)
  await expect(page.locator('.kpi', { hasText: 'Ventas' }).first()).toContainText('$ 47.962,60');
  await expect(page.locator('.kpi', { hasText: 'Gastos' }).first()).toContainText('$ 15.000,00');
  await expect(page.locator('.kpi', { hasText: 'Compras' }).first()).toContainText('$ 100.000,00');
  const neto = await page.locator('.kpi', { hasText: 'Resultado neto' }).locator('.kpi-valor').textContent();
  expect(centavos(neto)).toBe(4796260 - 10000000 - 1500000);
  const { hoy } = await api(request, 'GET', '/inicio');
  const balance = await api(request, 'GET', `/balance/dia?fecha=${hoy}`);
  expect(balance.totales.ventas).toBe(4796260);
  expect(balance.por_medio.reduce((s, m) => s + m.total, 0)).toBe(4796260);
  await expect(page.locator('canvas#g-dias')).toBeVisible();
  const porMedio = page.locator('.tarjeta', { hasText: 'Ventas por medio de pago' });
  await expect(porMedio).toContainText('Débito');
});

test('11. exportaciones a Excel y PDF', async () => {
  let descarga = page.waitForEvent('download');
  await page.locator('#exp-excel').click();
  expect((await descarga).suggestedFilename()).toMatch(/^balance-.*\.xlsx$/);
  descarga = page.waitForEvent('download');
  await page.locator('#exp-pdf').click();
  expect((await descarga).suggestedFilename()).toMatch(/^balance-.*\.pdf$/);
  await irA(page, 'productos');
  descarga = page.waitForEvent('download');
  await page.locator('#exportar').click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toMatch(/^productos-.*\.xlsx$/);
  // Reimportar la misma planilla: valida y no tiene errores
  const ruta = await archivo.path();
  await page.locator('#importar').click();
  await page.locator('#i-archivo').setInputFiles({
    name: 'productos.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await import('node:fs').then((fs) => fs.readFileSync(ruta)),
  });
  await expect(page.locator('#i-resultado')).toContainText('La planilla está bien');
  await page.keyboard.press('Escape');
});

test('12. respaldo y restauración', async () => {
  await irA(page, 'configuracion');
  await desbloquearConfiguracion();
  await page.locator('[data-sec="respaldos"]').click();
  await page.locator('#r-ahora').click();
  await expect(toast()).toContainText('Respaldo creado');
  await cerrarToasts();
  const filas = page.locator('#sec tbody tr');
  await expect(filas.first()).toContainText('manual');
  const descarga = page.waitForEvent('download');
  await filas.first().locator('[data-descargar]').click();
  expect((await descarga).suggestedFilename()).toMatch(/^respaldo-.*\.db$/);
  // Cambio posterior al respaldo: una categoría nueva
  await page.locator('[data-sec="categorias"]').click();
  await page.locator('[data-nueva="gasto"]').click();
  await page.locator('input[name="nombre"]').fill('Categoría temporal');
  await page.locator('input[name="nombre"]').press('Enter');
  await expect(page.locator('#sec')).toContainText('Categoría temporal');
  // Restaurar el respaldo manual
  await page.locator('[data-sec="respaldos"]').click();
  await page.locator('#sec tbody tr', { hasText: 'manual' }).first().locator('[data-restaurar]').click();
  await page.locator('dialog [data-si]').click();
  await expect(toast()).toContainText('restaurado');
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  await irA(page, 'gastos');
  await expect(page.locator('#g-cat')).not.toContainText('Categoría temporal');
  await expect(page.locator('#g-lista')).toContainText('Bolsas y papel');
});

test('13. facturación simulada de punta a punta', async () => {
  await irA(page, 'configuracion');
  await desbloquearConfiguracion();
  await page.locator('[data-sec="facturacion"]').click();
  await expect(page.locator('#sec')).toContainText('Pendiente de configuración');
  await page.locator('#f-modo').selectOption('simulado');
  await page.locator('#f-cuit').fill('30712345671');
  await page.locator('#f-pv').fill('3');
  await page.locator('#f-guardar').click();
  await page.getByRole('button', { name: 'Sí, confirmar' }).click();
  await expect(page.locator('#sec')).toContainText('Modo de prueba (simulado)');
  await cerrarToasts();
  await irA(page, 'caja');
  await page.locator('#fondo').fill('0');
  await page.locator('#fondo').press('Enter');
  await page.locator('#escaner').fill('7790001000019');
  await page.locator('#escaner').press('Enter');
  await expect(page.locator('#carrito')).toContainText('Carbón');
  await page.keyboard.press('F2');
  await page.locator('#cobro-monto').press('Enter');
  await expect(page.locator('dialog[data-modal="cobro"]')).toBeHidden();
  await cerrarToasts();
  await page.getByRole('tab', { name: 'Ventas del día' }).click();
  await page.locator('#contenido-caja tbody tr').first().locator('[data-ver]').click();
  await page.locator('#v-facturar').click();
  await page.locator('[data-aceptar]').click();
  await expect(toast()).toContainText('Venta facturada');
  await cerrarToasts();
  await expect(page.locator('#contenido-caja tbody tr').first()).toContainText('Facturada');
  await page.locator('#contenido-caja tbody tr').first().locator('[data-ver]').click();
  await expect(page.locator('.vista-previa-ticket')).toContainText('Factura C N° 0003-00000001');
  await expect(page.locator('.vista-previa-ticket')).toContainText('SIMULADO - SIN VALIDEZ FISCAL');
  await expect(page.locator('.vista-previa-ticket .qr svg')).toBeVisible();
  // Anular una venta facturada emite nota de crédito
  await page.locator('#v-anular').click();
  await page.locator('input[name="motivo"]').fill('Devolución');
  await page.locator('input[name="motivo"]').press('Enter');
  await expect(page.locator('#contenido-caja tbody tr').first()).toContainText('Anulada');
});
