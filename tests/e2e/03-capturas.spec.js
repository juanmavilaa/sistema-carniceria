// Capturas automáticas de cada pantalla en tema claro y oscuro, a 1366x768 y 1920x1080 (docs/capturas).
// También verifica que ninguna pantalla tenga desplazamiento horizontal (contenido que se sale).
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { PUERTO_SEMBRADO, PUERTO_VACIO } from '../../playwright.config.js';
import { ingresarPin, prepararPagina } from './ayudantes.js';

const BASE = `http://127.0.0.1:${PUERTO_SEMBRADO}`;
const CARPETA = 'docs/capturas';
mkdirSync(CARPETA, { recursive: true });

const TAMANIOS = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

async function sinDesborde(page, nombre) {
  const r = await page.evaluate(() => {
    const vista = document.querySelector('#vista') ?? document.scrollingElement;
    return {
      pagina: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      vista: vista.scrollWidth - vista.clientWidth,
    };
  });
  expect(r.pagina, `${nombre}: la página se sale de ancho`).toBeLessThanOrEqual(1);
  expect(r.vista, `${nombre}: el contenido se sale de ancho`).toBeLessThanOrEqual(1);
}

for (const tema of ['claro', 'oscuro']) {
  for (const tamanio of TAMANIOS) {
    test(`capturas ${tema} ${tamanio.width}x${tamanio.height}`, async ({ page }) => {
      await prepararPagina(page, { tema });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize(tamanio);
      const capturar = async (numero, nombre) => {
        await page.waitForTimeout(250);
        await sinDesborde(page, nombre);
        await page.screenshot({ path: `${CARPETA}/${numero}-${nombre}-${tema}-${tamanio.width}.png` });
      };

      // Asistente inicial (servidor vacío)
      await page.goto(`http://127.0.0.1:${PUERTO_VACIO}/`);
      await expect(page.getByRole('heading', { name: '¡Bienvenido!' })).toBeVisible();
      await page.locator('#a-nombre').fill('Carnicería Don Pepe');
      await capturar('01', 'asistente');

      // Caja con una venta en curso
      await page.goto(`${BASE}/#/caja`);
      const escaner = page.locator('#escaner');
      await escaner.fill('2000001012345');
      await escaner.press('Enter');
      await expect(page.locator('#carrito')).toContainText('Asado de tira');
      await escaner.fill('2*7790001000019');
      await escaner.press('Enter');
      await expect(page.locator('#carrito')).toContainText('Carbón');
      await escaner.fill('vacio');
      await escaner.press('Enter');
      await page.locator('#buscar-texto').press('Enter');
      await page.locator('#cant-valor').fill('1,2');
      await page.locator('#cant-valor').press('Enter');
      await escaner.fill('7790001000057');
      await escaner.press('Enter');
      await expect(page.locator('#carrito')).toContainText('Pan rallado');
      await capturar('02', 'caja');

      // Cobro con pago mixto en curso
      await page.keyboard.press('F2');
      await page.keyboard.press('Alt+Digit2');
      await page.locator('#cobro-monto').fill('20000');
      await page.locator('#cobro-monto').press('Enter');
      await page.locator('#cobro-monto').fill('30000');
      await capturar('03', 'cobro');
      await page.keyboard.press('Escape');
      await page.locator('#btn-cancelar').click();
      await page.locator('dialog [data-si]').click();

      // Ventas del día
      await page.getByRole('tab', { name: 'Ventas del día' }).click();
      await expect(page.locator('#contenido-caja tbody tr').first()).toBeVisible();
      await capturar('04', 'ventas-del-dia');

      for (const [numero, ruta] of [
        ['05', 'productos'],
        ['06', 'mercaderia'],
        ['08', 'proveedores'],
        ['09', 'gastos'],
        ['12', 'ayuda'],
      ]) {
        await page.goto(`${BASE}/#/${ruta}`);
        await expect(page.locator('#vista .encabezado')).toBeVisible();
        await capturar(numero, ruta);
      }

      // Mercadería: registrar lo que trajo un proveedor
      await page.goto(`${BASE}/#/mercaderia`);
      await page.locator('#nueva').click();
      await page.locator('#mc-producto').fill('Media res');
      await page.locator('#mc-total').fill('780000');
      await capturar('07', 'mercaderia-registrar');
      await page.keyboard.press('Escape');

      // Balance semanal con gráficos
      await page.goto(`${BASE}/#/balance`);
      await ingresarPin(page);
      await page.locator('#b-ant').click();
      await expect(page.locator('canvas#g-horas')).toBeVisible();
      await page.waitForTimeout(500);
      await capturar('10', 'balance');

      // Configuración: balanza con "Probar etiqueta"
      await page.goto(`${BASE}/#/configuracion`);
      // El PIN del balance sigue vigente, así que la configuración puede abrirse sin pedirlo otra vez.
      await expect(page.locator('#desbloquear, .config-nav').first()).toBeVisible();
      if (await page.locator('#desbloquear').isVisible()) {
        await page.locator('#desbloquear').click();
        await ingresarPin(page);
      }
      await page.locator('[data-sec="balanza"]').click();
      await page.locator('#b-codigo').fill('2000001012345');
      await page.locator('#b-codigo').press('Enter');
      await expect(page.locator('.etiqueta-partes')).toBeVisible();
      await page.locator('#b-res').scrollIntoViewIfNeeded();
      await capturar('11', 'configuracion-balanza');
      await page.locator('[data-sec="facturacion"]').click();
      await expect(page.locator('#sec')).toContainText('Pendiente de configuración');
      await capturar('13', 'configuracion-facturacion');
    });
  }
}
