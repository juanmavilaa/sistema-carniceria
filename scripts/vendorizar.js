// Copia las librerías de frontend desde node_modules a public/vendor
// para que el sistema funcione sin internet. Los archivos copiados se versionan en git.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const destino = join(raiz, 'public', 'vendor');
mkdirSync(destino, { recursive: true });

const archivos = [
  ['chart.js/dist/chart.umd.min.js', 'chart.umd.min.js'],
  ['lucide/dist/umd/lucide.min.js', 'lucide.min.js'],
  ['jspdf/dist/jspdf.umd.min.js', 'jspdf.umd.min.js'],
  ['jspdf-autotable/dist/jspdf.plugin.autotable.min.js', 'jspdf.plugin.autotable.min.js'],
  ['qrcode-generator/dist/qrcode.mjs', 'qrcode.mjs'],
  ['xlsx/dist/xlsx.full.min.js', 'xlsx.full.min.js'],
];
for (const [origen, nombre] of archivos) {
  copyFileSync(join(raiz, 'node_modules', origen), join(destino, nombre));
  console.log(`Copiado ${nombre}`);
}
