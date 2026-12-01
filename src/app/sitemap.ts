import type { MetadataRoute } from 'next';
import { estilos, piezasMini, salas, SITIO } from '@/lib/datos';
import { DOCUMENTOS, VIGENTE } from '@/components/LegalDatos';
import { notas } from '@/lib/blog';
import { leerFechas } from '@/lib/fechas';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  // Fecha en que cambió el JSON exportado (la primera, sembrada, es la de la última exportación: public/ no está en git) (contenido/export/fechas.json); sin ella, la entrada sale sin lastmod.
  const fechas = leerFechas();
  const fijas = ['', '/rooms', '/map', '/loaner', '/guestbook', '/for-agents', '/styles', '/collections', '/cinema', '/tech', '/souvenirs', '/zones/gallery', '/zones/observatory', '/workshop', '/warehouse', '/search', '/developers', '/developers/nvidia', '/about', '/contact', '/faq', '/blog'].map((r) => ({
    url: `${SITIO}${r}`, changeFrequency: 'weekly' as const, priority: r === '' ? 1 : 0.8,
  }));
  const legales = ['/legal', ...DOCUMENTOS.map((d) => d.ruta)].map((r) => ({
    url: `${SITIO}${r}`, lastModified: VIGENTE, changeFrequency: 'yearly' as const, priority: 0.3,
  }));
  return [
    ...fijas,
    ...legales,
    // Notas del blog: lastmod solo cambia cuando el contenido cambió de verdad (nota.json «actualizada»).
    ...notas().map((n) => ({ url: `${SITIO}/blog/${n.slug}`, lastModified: n.actualizada ?? n.fecha, changeFrequency: 'monthly' as const, priority: 0.7 })),
    // Todas las salas: el Worker quita, el día que se pide, las que todavía no abren (enseñan «próximamente» con noindex).
    // Así cada sala entra al sitemap el día que abre, sin volver a publicar (worker/sitemap.ts).
    ...salas().map((s) => ({ url: `${SITIO}/rooms/${s.id}`, lastModified: s.abre, changeFrequency: 'monthly' as const, priority: 0.7 })),
    ...estilos().map((e) => ({ url: `${SITIO}/styles/${e.id}`, lastModified: fechas.estilos[e.id], changeFrequency: 'monthly' as const, priority: 0.6 })),
    ...piezasMini().map((p) => ({ url: `${SITIO}/pieces/${p.id}`, lastModified: fechas.piezas[p.id], changeFrequency: 'yearly' as const, priority: 0.5 })),
  ];
}
