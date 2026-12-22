// Image Diff's tests. npm test: unit + desktop Chrome + iPhone (WebKit). npm run test:perf: the speed check, in a real
// Chrome window (placed off screen), because a headless browser doesn't draw the way the freezes need.
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.IDF_TEST_PORT || 4297);
const desk = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 820 }, deviceScaleFactor: 2 };

export default defineConfig({
  testDir: '.',
  globalSetup: './support/setup.mjs',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 2,
  reporter: [['list']],
  outputDir: './.cache/results',
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  webServer: { command: `node support/server.mjs ${PORT}`, url: `http://127.0.0.1:${PORT}/ready`, reuseExistingServer: false },
  projects: [
    { name: 'unit', testMatch: 'unit/**/*.spec.mjs', use: desk },
    { name: 'desktop', testMatch: 'e2e/**/*.spec.mjs', use: desk },
    { name: 'iphone', testMatch: 'e2e/**/*.spec.mjs', use: { ...devices['iPhone 15'] } },
    {
      name: 'perf',
      testMatch: 'perf/**/*.spec.mjs',
      use: { ...desk, channel: 'chrome', headless: false, launchOptions: { args: ['--window-position=-3000,0', '--window-size=1440,900'] } },
    },
  ],
});
