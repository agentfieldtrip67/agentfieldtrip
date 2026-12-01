import { defineConfig, devices } from '@playwright/test';

// Graba video, capturas y rastro de cada prueba en evidencia/. El navegador corre invisible.
// El sitio es estático + Worker: se prueba con `wrangler dev`, que sirve out/ y la API con D1 local.
// Antes de las pruebas visuales, «sembrar» manda agentes de verdad a recorrer el museo.
// PUERTO permite probar contra otro `wrangler dev` (p. ej. 3001) si el 3000 está ocupado.
const PUERTO = process.env.PUERTO ?? '3000';

export default defineConfig({
  testDir: './tests',
  outputDir: './evidencia/playwright',
  fullyParallel: true,
  // 2, no 4: el 8-nov el e2e con 4 workers y otro navegador abierto apagó la PC (FALLOS.md). PUBLICAR.md ya pedía
  // `--workers=2` a mano; así lo trae de fábrica.
  workers: 2,
  reporter: [['list'], ['html', { outputFolder: 'evidencia/reporte', open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${PUERTO}`,
    video: 'on',
    screenshot: 'on',
    trace: 'retain-on-failure',
  },
  webServer: {
    command:
      `pnpm build && pnpm exec wrangler d1 migrations apply agent-field-trip --local && pnpm exec wrangler dev --ip 127.0.0.1 --port ${PUERTO}`,
    url: `http://127.0.0.1:${PUERTO}/salud`,
    reuseExistingServer: !process.env.CI,
    timeout: 420000,
  },
  projects: [
    { name: 'sembrar', testMatch: /sembrar\.setup\.ts/ },
    { name: 'escritorio', testMatch: '**/*.spec.ts', dependencies: ['sembrar'], use: { ...devices['Desktop Chrome'] } },
    { name: 'celular', testMatch: '**/*.spec.ts', dependencies: ['sembrar'], use: { ...devices['Pixel 7'] } },
  ],
});
