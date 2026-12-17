import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  outputDir:'./test-results/demo',
  testMatch: '**/*.e2e.ts',
  timeout: 25_000,
  workers: 2,
  use: { baseURL: 'http://127.0.0.1:5174', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 940 } } }],
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 5174 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:5174', reuseExistingServer: false, env: { VITE_WORKSPACE_MODE:'demo', VITE_SUPABASE_URL:'', VITE_SUPABASE_PUBLISHABLE_KEY:'' } },
})
