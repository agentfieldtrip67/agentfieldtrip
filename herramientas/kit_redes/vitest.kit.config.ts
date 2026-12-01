import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Solo para el kit de redes: convierte las fachadas de cartón (src/components/Fachada.tsx) en SVG sueltos.
// Uso: pnpm exec vitest run --config herramientas/kit_redes/vitest.kit.config.ts
export default defineConfig({
  root: path.resolve(__dirname, '..', '..'),
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': path.resolve(__dirname, '..', '..', 'src') } },
  test: {
    include: ['herramientas/kit_redes/fachadas.kit.test.tsx'],
    environment: 'node',
  },
});
