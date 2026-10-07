// Servidor para las pruebas E2E: arranca siempre con una carpeta de datos vacía.
// Con SEMBRAR=1 carga antes los datos de ejemplo (igual que npm run seed).
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(process.env.DATA_DIR ?? 'tests/.tmp/e2e');
rmSync(dir, { recursive: true, force: true });
if (process.env.SEMBRAR === '1') await import('../../scripts/seed.js');
await import('../../src/index.js');
