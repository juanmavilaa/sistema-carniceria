// Arma el paquete para instalar en otra PC (por ejemplo con un pendrive), sin internet y sin instalar nada:
//   dist/SistemaCarniceria/       carpeta lista para copiar
//   dist/SistemaCarniceria.zip    la misma carpeta comprimida (más rápida de copiar al pendrive)
// Incluye Node.js (runtime/node.exe), solo las dependencias de producción y solo el binario de SQLite para Windows.
// Uso: npm run empaquetar   (en una PC con Windows de 64 bits)
import { execSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { raiz } from './comun.js';

if (process.platform !== 'win32' || process.arch !== 'x64') {
  console.error('El paquete se arma en Windows de 64 bits (incluye el node.exe de esta PC).');
  process.exit(1);
}

const paquete = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'));
const dist = join(raiz, 'dist');
const destino = join(dist, 'SistemaCarniceria');
const zip = join(dist, 'SistemaCarniceria.zip');
// Sin la clave secreta el sistema empaquetado no podría validar ninguna licencia y no arrancaría.
if (!existsSync(join(raiz, 'src', 'licencia', 'clave.js'))) {
  console.error(
    'Falta src/licencia/clave.js (la clave de la licencia, que no está en git). Copiala antes de empaquetar.',
  );
  process.exit(1);
}
rmSync(destino, { recursive: true, force: true });
rmSync(zip, { force: true });
mkdirSync(destino, { recursive: true });

const copiar = (origen, dest = origen) =>
  cpSync(join(raiz, origen), join(destino, dest), { recursive: true });

// 1. Código del sistema y scripts que se usan en el local
for (const c of ['src', 'public']) copiar(c);
for (const a of ['package.json', 'package-lock.json', '.npmrc', '.env.example', 'README.md']) copiar(a);
for (const a of readdirSync(raiz).filter((f) => f.endsWith('.bat'))) copiar(a);
mkdirSync(join(destino, 'scripts'));
for (const a of ['comun.js', 'reset.js', 'seed.js']) copiar(join('scripts', a));

// 2. Documentación para el usuario (y solo las capturas que usa)
mkdirSync(join(destino, 'docs', 'capturas'), { recursive: true });
const capturas = new Set();
for (const md of readdirSync(join(raiz, 'docs')).filter((f) => f.endsWith('.md'))) {
  const texto = readFileSync(join(raiz, 'docs', md), 'utf8');
  for (const [, img] of texto.matchAll(/\(capturas\/([^)]+\.png)\)/g)) capturas.add(img);
  copiar(join('docs', md));
}
for (const img of capturas) copiar(join('docs', 'capturas', img));

// 3. Dependencias de producción (sin compilar nada: SQLite trae su binario)
console.log('Instalando dependencias de producción…');
execSync('npm ci --omit=dev --ignore-scripts --no-audit --no-fund', { cwd: destino, stdio: 'inherit' });

// Se dejan solo los binarios de SQLite para Windows y se quita el código fuente de SQLite (no se compila).
const sqlite = join(destino, 'node_modules', 'better-sqlite3');
for (const d of ['deps', 'src', 'binding.gyp']) rmSync(join(sqlite, d), { recursive: true, force: true });
for (const f of readdirSync(join(sqlite, 'prebuilds'))) {
  if (!f.startsWith('win32-')) rmSync(join(sqlite, 'prebuilds', f), { force: true });
}

// 4. Node.js portátil (el mismo de esta PC)
mkdirSync(join(destino, 'runtime'));
cpSync(process.execPath, join(destino, 'runtime', 'node.exe'));
writeFileSync(
  join(destino, 'runtime', 'LEEME.txt'),
  `Node.js ${process.version} para Windows x64 (licencia MIT, https://nodejs.org).\r\n` +
    'Lo usa el sistema de carnicería para funcionar sin instalar nada. No borrar.\r\n',
);

// 5. Instrucciones rápidas
writeFileSync(
  join(destino, 'LEEME-PRIMERO.txt'),
  [
    `SISTEMA DE CAJA Y STOCK PARA CARNICERÍA - versión ${paquete.version}`,
    '',
    '1. Copiá esta carpeta completa a C:\\SistemaCarniceria',
    '2. Hacé doble clic en instalar.bat (no necesita internet).',
    '3. Quien instala activa la licencia de esta PC (docs\\INSTALACION.md, paso 3.4).',
    '4. Abrí el sistema con el acceso directo "Carnicería - Caja" del escritorio.',
    '5. La primera vez aparece el asistente: nombre del comercio, PIN del dueño, etc.',
    '',
    'Para cerrar el sistema del todo: detener.bat',
    'Para que se abra solo al prender la PC: iniciar-con-windows.bat',
    'Manual: docs\\MANUAL_USUARIO.md   Instalación detallada: docs\\INSTALACION.md',
    '',
  ].join('\r\n'),
);

// 6. Archivos .bat con fin de línea de Windows
for (const a of readdirSync(destino).filter((f) => f.endsWith('.bat'))) {
  const ruta = join(destino, a);
  writeFileSync(ruta, readFileSync(ruta, 'utf8').replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'));
}

// 7. Comprobaciones: el paquete arranca con su propio Node.js y su propia copia de SQLite
const prueba = execSync(
  `"${join(destino, 'runtime', 'node.exe')}" -e "const D=require('better-sqlite3');const d=new D(':memory:');console.log(d.prepare('select sqlite_version() v').get().v);require('fastify');"`,
  { cwd: destino, encoding: 'utf8' },
).trim();
console.log(`Prueba de SQLite con el Node.js del paquete: ${prueba}`);

// 8. Comprimido
console.log('Comprimiendo…');
execSync(
  `powershell -NoProfile -Command "Compress-Archive -Path '${destino}' -DestinationPath '${zip}' -CompressionLevel Optimal"`,
  { stdio: 'inherit' },
);

function tamanio(ruta) {
  const st = statSync(ruta);
  if (!st.isDirectory()) return st.size;
  return readdirSync(ruta).reduce((s, f) => s + tamanio(join(ruta, f)), 0);
}
const mb = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`;
console.log(`\nListo:\n  Carpeta: ${relative(raiz, destino)} (${mb(tamanio(destino))})`);
console.log(`  Comprimido: ${relative(raiz, zip)} (${mb(statSync(zip).size)})`);
if (!existsSync(join(destino, 'node_modules', 'fastify'))) process.exit(1);
