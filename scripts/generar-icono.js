// Herramienta de desarrollo: genera public/img/icono.ico (para los accesos directos de Windows)
// a partir de public/img/icono.svg. Uso: node scripts/generar-icono.js
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { raiz } from './comun.js';

const svg = readFileSync(join(raiz, 'public', 'img', 'icono.svg'), 'utf8');
const tamanios = [16, 32, 48, 256];
const navegador = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' });
const pagina = await navegador.newPage();
const imagenes = [];
for (const t of tamanios) {
  await pagina.setViewportSize({ width: t, height: t });
  await pagina.setContent(
    `<style>html,body{margin:0;background:transparent}</style>${svg.replace('<svg ', `<svg width="${t}" height="${t}" `)}`,
  );
  imagenes.push(await pagina.screenshot({ omitBackground: true }));
}
await navegador.close();

// Formato ICO con imágenes PNG embebidas (soportado desde Windows Vista).
const cabecera = Buffer.alloc(6 + 16 * imagenes.length);
cabecera.writeUInt16LE(0, 0);
cabecera.writeUInt16LE(1, 2);
cabecera.writeUInt16LE(imagenes.length, 4);
let desplazamiento = cabecera.length;
imagenes.forEach((png, i) => {
  const t = tamanios[i];
  const base = 6 + 16 * i;
  cabecera.writeUInt8(t >= 256 ? 0 : t, base);
  cabecera.writeUInt8(t >= 256 ? 0 : t, base + 1);
  cabecera.writeUInt8(0, base + 2);
  cabecera.writeUInt8(0, base + 3);
  cabecera.writeUInt16LE(1, base + 4);
  cabecera.writeUInt16LE(32, base + 6);
  cabecera.writeUInt32LE(png.length, base + 8);
  cabecera.writeUInt32LE(desplazamiento, base + 12);
  desplazamiento += png.length;
});
writeFileSync(join(raiz, 'public', 'img', 'icono.ico'), Buffer.concat([cabecera, ...imagenes]));
writeFileSync(join(raiz, 'public', 'img', 'icono-256.png'), imagenes[imagenes.length - 1]);
console.log('Ícono generado en public/img/icono.ico');
