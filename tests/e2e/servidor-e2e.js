// Servidor para las pruebas E2E: arranca siempre con una carpeta de datos vacía.
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(process.env.DATA_DIR ?? 'tests/.tmp/e2e');
rmSync(dir, { recursive: true, force: true });
await import('../../src/index.js');
