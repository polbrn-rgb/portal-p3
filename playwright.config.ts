import { defineConfig, devices } from '@playwright/test';

// Rode com "npm run test:e2e": ele liga os emuladores antes e desliga depois.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  // CI com emuladores e 2 navegadores ao mesmo tempo: gravações podem levar alguns segundos.
  expect: { timeout: process.env.CI ? 10_000 : 5_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
    // Sem idioma UTF-8 no sistema, o Chromium troca nomes de arquivo com acento (ç, ã, ª) por "download".
    launchOptions: { env: { ...process.env, LANG: process.env.LANG || 'C.UTF-8' } },
  },
  // Todo teste roda em tela de celular e de computador.
  projects: [
    { name: 'celular', use: { ...devices['Pixel 7'] } },
    { name: 'computador', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npx vite build --mode emulador && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
