import { defineConfig } from '@playwright/test'

// Lets the allocation test in tests/ribbon.unit.spec.ts force a collection (workers inherit this).
process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, '--expose-gc'].filter(Boolean).join(' ')

export default defineConfig({
  testDir: 'tests',
  testIgnore: /prod\.spec\.ts/, // production smoke test runs against `vite preview` via playwright.prod.config.ts
  timeout: 90_000,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: process.env.PW_JSON ?? 'evidence/task-002b/playwright-results.json' }]],
  use: { baseURL: 'http://127.0.0.1:5173', channel: 'msedge', launchOptions: { args: (process.env.SOFTWARE_GL ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu']).concat('--js-flags=--expose-gc') } },
  webServer: { command: 'pnpm dev --port 5173 --strictPort', url: 'http://127.0.0.1:5173', reuseExistingServer: true, timeout: 60_000 },
})
