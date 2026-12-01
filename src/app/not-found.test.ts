import type { Metadata } from 'next';
import { describe, expect, it, vi } from 'vitest';
import { resolveAlternates } from 'next/dist/lib/metadata/resolvers/resolve-basics';
import { resolveOpenGraph } from 'next/dist/lib/metadata/resolvers/resolve-opengraph';

vi.mock('@/components/Enlace', () => ({ default: () => null }));
vi.mock('@/components/Bi', () => ({ Bi: () => null }));

import * as pagina from './not-found';

// Verificación del 22-nov: out/404.html heredaba del layout el canónico de la portada y og:url «./», que Next resuelve
// como https://agentfieldtrip.com/_not-found (y esa dirección responde 200 en vivo). Un 404 no tiene dirección propia.
// Next le pone noindex solo; aquí se revisa con sus mismas funciones que no herede ni el canónico ni og:url.
const base = new URL('https://agentfieldtrip.com');
const contexto = { trailingSlash: false, isStaticMetadataRouteFile: false };
const metadata = (pagina as { metadata?: Metadata }).metadata;

describe('la página 404 no anuncia ninguna dirección', () => {
  it('declara su propio canónico vacío: sin él heredaría el de la portada', async () => {
    expect(metadata?.alternates, 'not-found.tsx debe declarar alternates').toBeDefined();
    const alt = await resolveAlternates(metadata!.alternates, base, Promise.resolve('/_not-found'), contexto);
    expect(alt?.canonical ?? null).toBeNull();
  });

  it('su openGraph no lleva og:url (el del layout salía como /_not-found)', async () => {
    expect(metadata?.openGraph, 'not-found.tsx debe declarar openGraph: el de una página reemplaza entero el del layout').toBeDefined();
    const og = await resolveOpenGraph(metadata!.openGraph, base, Promise.resolve('/_not-found'), contexto, null);
    expect(og?.url ?? null).toBeNull(); // Next deja `url: null` y entonces no escribe la etiqueta og:url
    expect(og).toMatchObject({ type: 'website', siteName: 'Agent Field Trip' });
  });
});
