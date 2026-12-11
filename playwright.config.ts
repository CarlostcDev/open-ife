import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  use: { baseURL: 'http://127.0.0.1:4210', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/demo.mjs',
    url: 'http://127.0.0.1:4210/api/health',
    env: { OPENIFE_DEMO_PORT: '4210', OPENIFE_PORT: '4310', OPENIFE_DEMO_DATA_FILE: '' },
    timeout: 30000,
  },
});
