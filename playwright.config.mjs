import { defineConfig } from '@playwright/test';
// Uses the installed Chrome (or, in Docker, PW_CHANNEL=chromium) and the separate test copy on port 8091 (or $LWA_TEST_PORT), never the real app.
export default defineConfig({
  testDir: 'tests/browser', outputDir: 'test-results', workers: 1, reporter: 'list',
  use: { baseURL: `http://localhost:${process.env.LWA_TEST_PORT || 8091}`, channel: process.env.PW_CHANNEL || 'chrome', screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  // tests/browser/run.sh runs each of these on its own: add a new one to its list too.
  projects: [
    { name: 'desktop', use: { viewport: { width: 2000, height: 1022 } } },
    { name: 'laptop', use: { viewport: { width: 1366, height: 700 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 800 } } },
  ],
});
