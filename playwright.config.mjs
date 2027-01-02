import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const port = process.env.ROJFRESH_E2E_PORT || '3139'
const baseURL = 'http://127.0.0.1:' + port
const isolated = process.env.ROJFRESH_LOCAL_E2E === '1'
if (isolated && !/^http:\/\/127\.0\.0\.1:\d+\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL || '')) {
  throw Error('Write tests require a disposable loopback Supabase project.')
}
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/provision-local.mjs',
  expect: { timeout: 15000 },
  workers: 1,
  retries: 0,
  timeout: 60000,
  outputDir: '.next/e2e-results',
  use: {
    baseURL,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    launchOptions: process.env.ROJFRESH_BROWSER_EXECUTABLE
      ? { executablePath: process.env.ROJFRESH_BROWSER_EXECUTABLE }
      : existsSync(edge) ? { executablePath: edge } : {},
  },
  webServer: {
    command: 'npm run start -- -H 127.0.0.1 -p ' + port,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60000,
  },
})
