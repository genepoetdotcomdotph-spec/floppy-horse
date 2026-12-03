import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60000,
  workers: 1,
  use: {
    baseURL: 'http://localhost:4173',
    headless: true, viewport: { width: 1024, height: 600 },
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'npm run build && rm -f ./test-results/e2e.db* && PORT=4173 DB_PATH=./test-results/e2e.db node server/index.js',
    port: 4173, reuseExistingServer: false, timeout: 60000,
  },
});
