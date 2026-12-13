import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://127.0.0.1:4488/workout-log/',
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 2,
    serviceWorkers: 'allow',
  },
  webServer: {
    command: 'node scripts/serve-subpath.mjs',
    url: 'http://127.0.0.1:4488/workout-log/',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
