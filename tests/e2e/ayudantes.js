import { expect } from '@playwright/test';

/** Código de barras de anulación que trae el sistema hasta que el dueño genere uno propio. */
export const CODIGO_ANULACION = '7798162838854';

/** Evita el diálogo real de impresión y cuenta cuántas veces se imprimió. */
export async function prepararPagina(page, { tema } = {}) {
  await page.addInitScript((t) => {
    window.print = () => {
      window.__impresiones = (window.__impresiones ?? 0) + 1;
    };
    if (t) localStorage.setItem('tema', t);
  }, tema ?? null);
}

/** Llamada directa a la API desde el contexto de pruebas. */
export async function api(request, metodo, ruta, cuerpo, token) {
  const headers = { 'x-carniceria': '1' };
  if (token) headers['x-token-duenio'] = token;
  const r = await request.fetch(`/api${ruta}`, { method: metodo, data: cuerpo, headers });
  const json = await r.json().catch(() => null);
  if (!r.ok()) throw new Error(`${metodo} ${ruta}: ${r.status()} ${JSON.stringify(json)}`);
  return json;
}

export async function token(request, pin = '1234') {
  return (await api(request, 'POST', '/pin/verificar', { pin })).token;
}

/** Ingresa el PIN en el modal si aparece. */
export async function ingresarPin(page, pin = '1234') {
  const campo = page.locator('#campo-pin');
  await expect(campo).toBeVisible();
  await campo.fill(pin);
  await campo.press('Enter');
  await expect(campo).toBeHidden();
}

export async function irA(page, ruta) {
  await page.goto(`/#/${ruta}`);
  await expect(page.locator('#vista')).not.toBeEmpty();
}

/** Toma el número que muestra un texto con formato "$ 1.234,56" y lo devuelve en centavos. */
export function centavos(texto) {
  const limpio = texto.replace(/[^\d,-]/g, '').replace(',', '.');
  return Math.round(Number(limpio) * 100);
}
