import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'mix.spec.ts',
  outputDir: '/tmp/fixture-ghep-results',
  maxFailures: 1,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  reporter: 'json',
  use: { baseURL: 'https://localhost', ignoreHTTPSErrors: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', serviceWorkers: 'block', trace: 'off' },
  projects: [
    { name: 'chromium-1440', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'chromium-390', use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'webkit-375', use: { browserName: 'webkit', viewport: { width: 375, height: 812 }, hasTouch: true } },
  ],
});
