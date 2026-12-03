// Production-build smoke test: runs tests/prod.spec.ts against `vite preview` (the built dist/). Run `pnpm build` first.
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  testMatch: /prod\.spec\.ts/,
  timeout: 90_000,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: process.env.PW_JSON ?? 'evidence/task-002b/playwright-prod-results.json' }]],
  use: { baseURL: 'http://127.0.0.1:4173', channel: 'msedge', launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] } },
  webServer: { command: 'pnpm preview --port 4173 --strictPort', url: 'http://127.0.0.1:4173', reuseExistingServer: false, timeout: 60_000 },
})
