// Accesibilidad con axe-core: ninguna pantalla ni ventana principal puede tener violaciones serias o críticas.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PUERTO_SEMBRADO, PUERTO_VACIO } from '../../playwright.config.js';
import { ingresarPin, prepararPagina } from './ayudantes.js';

const BASE = `http://127.0.0.1:${PUERTO_SEMBRADO}`;

async function analizar(page, nombre) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const graves = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const detalle = graves.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(' '))
        .join('\n  ')}`,
  );
  expect(detalle, `Violaciones en ${nombre}`).toEqual([]);
}

for (const tema of ['claro', 'oscuro']) {
  test.describe(`tema ${tema}`, () => {
    test.beforeEach(async ({ page }) => {
      await prepararPagina(page, { tema });
      // Sin animaciones: axe mide el contraste del estado final y no a mitad de una transición.
      await page.emulateMedia({ reducedMotion: 'reduce' });
    });

    test('pantallas principales', async ({ page }) => {
      // Stock ya no está en el menú (este comercio no controla stock).
      const pantallas = ['caja', 'productos', 'mercaderia', 'proveedores', 'gastos', 'balance', 'ayuda'];
      for (const p of pantallas) {
        await page.goto(`${BASE}/#/${p}`);
        // El balance pide el PIN del dueño.
        if (p === 'balance') await ingresarPin(page);
        await expect(page.locator('#vista .encabezado')).toBeVisible();
        await page.waitForTimeout(400);
        await analizar(page, p);
      }
    });

    test('pestañas de caja y ganancia en mercadería', async ({ page }) => {
      await page.goto(`${BASE}/#/caja`);
      for (const pestania of ['Ventas del día', 'Ventas anuladas', 'Pendientes de facturar']) {
        await page.getByRole('tab', { name: pestania }).click();
        await page.waitForTimeout(300);
        await analizar(page, `caja › ${pestania}`);
      }
      // Las cajas anteriores piden el PIN del dueño.
      await page.getByRole('tab', { name: 'Cajas anteriores' }).click();
      await ingresarPin(page);
      await page.waitForTimeout(300);
      await analizar(page, 'caja › Cajas anteriores');
      await page.goto(`${BASE}/#/mercaderia`);
      // Si el PIN sigue vigente (5 minutos), la ganancia ya se ve.
      await expect(page.locator('#ver-ganancia, .kpi').first()).toBeVisible();
      if (await page.locator('#ver-ganancia').isVisible()) {
        await page.locator('#ver-ganancia').click();
        await ingresarPin(page);
      }
      await expect(page.locator('.kpi', { hasText: 'Ganancia estimada' })).toBeVisible();
      await analizar(page, 'mercadería con ganancia');
    });

    test('ventanas de la caja', async ({ page }) => {
      await page.goto(`${BASE}/#/caja`);
      await page.locator('#escaner').fill('7790001000019');
      await page.locator('#escaner').press('Enter');
      await expect(page.locator('#carrito')).toContainText('Carbón');
      await analizar(page, 'caja con venta en curso');
      await page.keyboard.press('F2');
      await expect(page.locator('dialog[data-modal="cobro"]')).toBeVisible();
      await analizar(page, 'ventana de cobro');
      await page.keyboard.press('Escape');
      await page.keyboard.press('F4');
      await page.locator('#buscar-texto').fill('asado');
      await expect(page.locator('#resultados [role="option"]').first()).toBeVisible();
      await analizar(page, 'búsqueda de productos');
      await page.locator('#buscar-texto').press('Enter');
      await expect(page.locator('#cant-valor')).toBeVisible();
      await analizar(page, 'cantidad');
      await page.keyboard.press('Escape');
      await page.keyboard.press('F7');
      await analizar(page, 'descuento');
      await page.keyboard.press('Escape');
      await page.locator('#btn-cerrar-caja').click();
      // Hay una venta en curso: primero pide confirmación.
      await page.locator('dialog [data-si]').click();
      await expect(page.locator('dialog[data-modal="cierre"]')).toBeVisible();
      await analizar(page, 'cierre de caja');
      await page.keyboard.press('Escape');
      await page.locator('#btn-cancelar').click();
      await page.locator('dialog [data-si]').click();
    });

    test('configuración (todas las secciones) y PIN', async ({ page }) => {
      await page.goto(`${BASE}/#/configuracion`);
      await analizar(page, 'configuración bloqueada');
      await page.locator('#desbloquear').click();
      await expect(page.locator('#campo-pin')).toBeVisible();
      await analizar(page, 'ventana de PIN');
      await ingresarPin(page);
      for (const sec of [
        'comercio',
        'ticket',
        'apariencia',
        'medios',
        'categorias',
        'operacion',
        'balanza',
        'facturacion',
        'respaldos',
        'seguridad',
      ]) {
        await page.locator(`[data-sec="${sec}"]`).click();
        await page.waitForTimeout(300);
        await analizar(page, `configuración › ${sec}`);
      }
      await page.locator('[data-sec="balanza"]').click();
      await page.locator('#b-codigo').fill('2000001012345');
      await page.locator('#b-codigo').press('Enter');
      await expect(page.locator('.etiqueta-partes')).toBeVisible();
      await analizar(page, 'probar etiqueta');
    });

    test('formularios de productos, proveedores y mercadería', async ({ page }) => {
      await page.goto(`${BASE}/#/productos`);
      await page.locator('#nuevo').click();
      await analizar(page, 'nuevo producto');
      await page.keyboard.press('Escape');
      await page.locator('#precios').click();
      await analizar(page, 'actualizar precios');
      await page.keyboard.press('Escape');
      await page.locator('#importar').click();
      await analizar(page, 'importar productos');
      await page.keyboard.press('Escape');
      await page.goto(`${BASE}/#/proveedores`);
      await page.locator('#nuevo').click();
      await analizar(page, 'nuevo proveedor');
      await page.keyboard.press('Escape');
      await page.goto(`${BASE}/#/mercaderia`);
      await page.locator('#nueva').click();
      await expect(page.locator('#mc-producto')).toBeVisible();
      await analizar(page, 'registrar mercadería');
      await page.keyboard.press('Escape');
    });

    test('asistente inicial', async ({ page }) => {
      await page.goto(`http://127.0.0.1:${PUERTO_VACIO}/`);
      await expect(page.getByRole('heading', { name: '¡Bienvenido!' })).toBeVisible();
      await analizar(page, 'asistente');
    });
  });
}
