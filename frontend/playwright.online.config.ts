import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir:'./tests',
  testMatch:'**/*.online.ts',
  outputDir:'./test-results/online',
  use:{ ...devices['Desktop Chrome'], baseURL:'http://127.0.0.1:5176' },
  webServer:{
    command:'npm run dev -- --host 127.0.0.1 --port 5176 --strictPort --bypass-lock',
    url:'http://127.0.0.1:5176',
    reuseExistingServer:false,
    env:{
      VITE_WORKSPACE_MODE:'online',
      VITE_API_BASE_URL:'https://vertix-api.example/api/v1',
      VITE_SUPABASE_URL:'https://vertixtest.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic_browser_fixture',
    },
  },
})
