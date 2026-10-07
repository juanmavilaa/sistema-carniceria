import { defineConfig } from '@playwright/test';

const PUERTO = 3299;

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
  },
  webServer: {
    command: 'node tests/e2e/servidor-e2e.js',
    url: `http://127.0.0.1:${PUERTO}/api/salud`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { PUERTO: String(PUERTO), DATA_DIR: 'tests/.tmp/e2e', NIVEL_LOG: 'warn' },
  },
});
