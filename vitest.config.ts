import { defineConfig } from 'vitest/config';

// Unitarias: Worker y librerías. Las pruebas de tests/ son de Playwright (pnpm test:e2e).
export default defineConfig({
  test: {
    include: ['worker/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['tests/**', 'node_modules/**', 'out/**', '.next/**'],
    setupFiles: ['worker/preparar-pruebas.ts'],
  },
});
