import { defineConfig } from '@playwright/test';

export const PUERTO = 3299;
export const PUERTO_SEMBRADO = 3298;
export const PUERTO_VACIO = 3297;

function servidor(puerto, dataDir, extra = {}) {
  return {
    command: 'node tests/e2e/servidor-e2e.js',
    url: `http://127.0.0.1:${puerto}/api/salud`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { PUERTO: String(puerto), DATA_DIR: dataDir, NIVEL_LOG: 'warn', ...extra },
  };
}

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PUERTO}`,
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
    viewport: { width: 1366, height: 768 },
    acceptDownloads: true,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'retain-on-failure',
    actionTimeout: 15_000,
    launchOptions: { args: ['--lang=es-419'] },
  },
  webServer: [
    // Servidor vacío para el día completo (arranca con el asistente).
    servidor(PUERTO, 'tests/.tmp/e2e'),
    // Servidor con datos de ejemplo (npm run seed) para accesibilidad y capturas.
    servidor(PUERTO_SEMBRADO, 'tests/.tmp/sembrado', { SEMBRAR: '1' }),
    // Servidor vacío para capturar el asistente inicial.
    servidor(PUERTO_VACIO, 'tests/.tmp/vacio'),
  ],
});
