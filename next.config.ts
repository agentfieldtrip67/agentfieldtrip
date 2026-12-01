import type { NextConfig } from 'next';

// Exportación estática: las salas y piezas son archivos que Cloudflare sirve desde caché.
// Las cabeceras de seguridad viven en public/_headers (Cloudflare las aplica a los assets)
// y en el Worker para lo dinámico: con `output: "export"` Next no aplica headers().
const config: NextConfig = {
  output: 'export',
  trailingSlash: false,
  poweredByHeader: false,
  images: { unoptimized: true },
  // El 5-nov la PC se congeló y se reinició durante un build: con 12 núcleos Next abría hasta 11 procesos y cada uno
  // carga todo el museo (miles de piezas). Con 4 tarda un poco más y no se acaba la memoria. Nunca dos builds a la vez.
  // Sin caché de Turbopack entre builds (viene encendida desde Next 16.3). El 21-nov, con la caché puesta, dos builds
  // seguidos salieron con el CSS viejo después de cambiar solo globals.css: las utilidades nuevas sí entraban, las
  // reglas escritas a mano no. Apartando .next/cache/turbopack salió bien. El build tarda lo mismo (casi todo es exportar páginas).
  experimental: { cpus: 4, turbopackFileSystemCacheForBuild: false },
  // Sin esta regla Tailwind no genera ninguna utilidad (la plantilla traía el paquete pero no la conexión).
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
};

export default config;
