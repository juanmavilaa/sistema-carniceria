// Copia las librerías de frontend desde node_modules a public/vendor
// para que el sistema funcione sin internet. Los archivos copiados se versionan en git.
// Además genera public/vendor/iconos.js solo con los íconos de Lucide que usa la interfaz
// (en lugar de cargar la librería completa con más de 2.000 íconos).
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const destino = join(raiz, 'public', 'vendor');
mkdirSync(destino, { recursive: true });

const archivos = [
  ['chart.js/dist/chart.umd.min.js', 'chart.umd.min.js'],
  ['jspdf/dist/jspdf.umd.min.js', 'jspdf.umd.min.js'],
  ['jspdf-autotable/dist/jspdf.plugin.autotable.min.js', 'jspdf.plugin.autotable.min.js'],
  ['qrcode-generator/dist/qrcode.mjs', 'qrcode.mjs'],
  ['xlsx/dist/xlsx.full.min.js', 'xlsx.full.min.js'],
];
for (const [origen, nombre] of archivos) {
  copyFileSync(join(raiz, 'node_modules', origen), join(destino, nombre));
  console.log(`Copiado ${nombre}`);
}
rmSync(join(destino, 'lucide.min.js'), { force: true });

// ------------------------------------------------------------------ Íconos usados

const ventana = {};
vm.runInNewContext(
  readFileSync(join(raiz, 'node_modules', 'lucide', 'dist', 'umd', 'lucide.min.js'), 'utf8'),
  {
    window: ventana,
    self: ventana,
    globalThis: ventana,
  },
);
const todos = ventana.lucide.icons;
const pascal = (nombre) =>
  nombre
    .split('-')
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join('');

function archivosJs(dir) {
  return readdirSync(dir).flatMap((f) => {
    const ruta = join(dir, f);
    return statSync(ruta).isDirectory() ? archivosJs(ruta) : f.endsWith('.js') ? [ruta] : [];
  });
}

// Cualquier texto entre comillas que sea el nombre de un ícono de Lucide se incluye.
const usados = new Set();
for (const archivo of archivosJs(join(raiz, 'public', 'js'))) {
  for (const [, nombre] of readFileSync(archivo, 'utf8').matchAll(
    /['"`]([a-z][a-z0-9]*(?:-[a-z0-9]+)*)['"`]/g,
  )) {
    if (todos[pascal(nombre)]) usados.add(nombre);
  }
}
const iconos = Object.fromEntries([...usados].sort().map((n) => [n, todos[pascal(n)]]));
writeFileSync(
  join(destino, 'iconos.js'),
  `// Generado por scripts/vendorizar.js a partir de Lucide (licencia ISC). No editar a mano.\nexport const ICONOS = ${JSON.stringify(iconos)};\n`,
);
console.log(`Generado iconos.js con ${usados.size} íconos`);
