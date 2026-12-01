import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generado o de terceros: evidencia de pruebas, mediciones, estado local de wrangler, entorno de Python.
    "evidencia/**",
    ".lighthouseci/**",
    ".wrangler/**",
    "contenido/**",
    // Fuera del producto: copias de git worktree (.claude/worktrees), el repo público del SDK (publico/, fuera de git)
    // y los entregables (pitch, recuerdos 3D). Sin esto `pnpm lint` daba 626 errores, ninguno en src/, worker/,
    // tests/ ni scripts/ (22-nov-2026).
    ".claude/**",
    "publico/**",
    "entregables/**",
  ]),
]);

export default eslintConfig;
