import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir:'./tests',
  outputDir:'./test-results/live',
  testMatch:'**/*.live.ts',
  workers:1,
  timeout:180_000,
  use:{
    ...devices['Desktop Chrome'],
    viewport:{ width:1536, height:864 },
    baseURL:'http://127.0.0.1:5173',
  },
})
