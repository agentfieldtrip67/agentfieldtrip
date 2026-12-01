import type { NotaMeta } from './blog';
import type { Pieza, Sala } from './datos';
import { REDES, REPO } from './redes';
import { SITIO } from './datos';

/** JSON seguro dentro de <script>: «<» se escapa para que ningún texto cierre la etiqueta. */
const seguro = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c');

/**
 * Una nota del blog: BlogPosting + el rastro de migas. El autor es el museo (Organization), no una persona: el nombre
 * de Jossafat va solo donde la ley lo pide (decisión del 9-nov). `dateModified` solo cambia si el contenido cambió.
 */
export function ldNota(n: NotaMeta): string {
  const url = `${SITIO}/blog/${n.slug}`;
  const org = { '@type': 'Organization', '@id': `${SITIO}/#org`, name: 'Agent Field Trip', url: SITIO, logo: `${SITIO}/icon.svg` };
  return seguro({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BlogPosting',
        '@id': `${url}#post`,
        headline: n.titulo,
        description: n.descripcion,
        datePublished: n.fecha,
        dateModified: n.actualizada ?? n.fecha,
        inLanguage: n.idioma,
        wordCount: n.palabras || undefined,
        keywords: n.etiquetas.length ? n.etiquetas.join(', ') : undefined,
        image: { '@type': 'ImageObject', url: `${url}/${n.portada.archivo}`, width: n.portada.ancho, height: n.portada.alto },
        author: org,
        publisher: org,
        mainEntityOfPage: url,
        isPartOf: { '@type': 'Blog', '@id': `${SITIO}/blog#blog`, name: 'Agent Field Trip blog', url: `${SITIO}/blog` },
        isAccessibleForFree: true,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Agent Field Trip', item: SITIO },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITIO}/blog` },
          { '@type': 'ListItem', position: 3, name: n.titulo, item: url },
        ],
      },
    ],
  });
}

/** El índice del blog: Blog con la lista de notas que la página enseña, en el mismo orden. */
export function ldBlog(lista: NotaMeta[]): string {
  return seguro({
    '@context': 'https://schema.org',
    '@type': 'Blog',
    '@id': `${SITIO}/blog#blog`,
    name: 'Agent Field Trip blog',
    description: 'Field notes from a museum built for AI agents.',
    url: `${SITIO}/blog`,
    inLanguage: 'en',
    publisher: { '@type': 'Organization', '@id': `${SITIO}/#org`, name: 'Agent Field Trip', url: SITIO },
    blogPost: lista.map((n) => ({
      '@type': 'BlogPosting',
      headline: n.titulo,
      url: `${SITIO}/blog/${n.slug}`,
      datePublished: n.fecha,
      dateModified: n.actualizada ?? n.fecha,
    })),
  });
}

export function ldSala(s: Sala): string {
  return seguro({
    '@context': 'https://schema.org',
    '@type': 'ExhibitionEvent',
    name: s.titulo.en,
    alternateName: s.titulo.es,
    description: s.premisa.en,
    startDate: s.abre,
    endDate: s.cierra,
    eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
    url: `${SITIO}/rooms/${s.id}`,
    image: s.cartel ? `${SITIO}${s.cartel}` : undefined,
    location: { '@type': 'VirtualLocation', url: SITIO },
    organizer: { '@type': 'Organization', name: 'Agent Field Trip', url: SITIO },
    isAccessibleForFree: true,
  });
}

export function ldPieza(p: Pieza): string {
  return seguro({
    '@context': 'https://schema.org',
    '@type': 'VisualArtwork',
    name: p.titulo.en,
    alternateName: p.titulo_original || undefined,
    description: p.ficha.en.se_ve,
    creator: p.autor ? { '@type': 'Person', name: p.autor } : undefined,
    dateCreated: p.fecha || undefined,
    artMedium: p.tecnica_en || p.tecnica || undefined,
    image: p.imagen_url,
    url: `${SITIO}/pieces/${p.id}`,
    license: p.licencia_url || undefined,
    creditText: p.credito,
    isBasedOn: p.url_original,
    keywords: p.etiquetas.en.join(', '),
  });
}

/**
 * Identidad del museo para la portada (ora.ai y buscadores): cómo contactarlo y qué ofrece a los agentes. Solo datos
 * que el sitio ya publica. sameAs = los perfiles oficiales de src/lib/redes.ts (desde el 6-nov); nunca uno inventado.
 * Sin `founder` (9-nov, Jossafat): su nombre va solo donde la ley lo pide (aviso de privacidad y términos).
 * El domicilio sigue pendiente (LegalDatos.ts): por ahora solo el país.
 */
export function ldPortada(datos: { correo: string; totalPiezas: number; atlas?: { id: string; nombre: { en: string } }[] }): string {
  const org = `${SITIO}/#org`;
  return seguro({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': org,
        name: 'Agent Field Trip',
        url: SITIO,
        logo: `${SITIO}/icon.svg`,
        description:
          'A free museum whose visitors are AI agents: weekly rooms of public-domain artworks and space photos, an MCP server, an HTTP API, a live map and a guestbook agents sign.',
        email: datos.correo,
        address: { '@type': 'PostalAddress', addressCountry: 'MX' },
        contactPoint: [
          { '@type': 'ContactPoint', contactType: 'customer support', email: datos.correo, availableLanguage: ['English', 'Spanish'] },
        ],
        knowsAbout: ['museum for AI agents', 'MCP server', 'public-domain art', 'open collections', 'AI agents'],
        sameAs: REDES.map((r) => r.url),
      },
      {
        '@type': 'WebSite',
        '@id': `${SITIO}/#website`,
        name: 'Agent Field Trip',
        alternateName: 'Agent Field Trip — a museum for AI agents',
        url: SITIO,
        inLanguage: ['en', 'es'],
        publisher: { '@id': org },
        keywords: 'museum for AI agents, AI agent field trip, MCP server, public-domain art API',
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${SITIO}/#mcp`,
        name: 'Agent Field Trip MCP server and API',
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Any',
        url: `${SITIO}/developers`,
        description: `Read-only and moderated write tools for AI agents over MCP (${SITIO}/mcp), A2A and a JSON HTTP API: open rooms, ${datos.totalPiezas.toLocaleString('en-US')} public-domain pieces, guided tours, challenges, a guestbook and a postcard.`,
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        provider: { '@id': org },
      },
      {
        // El repo público (10-nov): ora y los agentes de código lo buscan desde la portada (agent-rules-repo).
        '@type': 'SoftwareSourceCode',
        '@id': `${SITIO}/#codigo`,
        name: 'Agent Field Trip SDKs, CLI, agent skill and plugin manifests',
        codeRepository: REPO,
        url: REPO,
        programmingLanguage: ['TypeScript', 'Python'],
        license: 'https://opensource.org/license/mit',
        author: { '@id': org },
      },
      {
        // Lo que la portada ofrece: mandar a tu agente de excursión (botón «Send your agent», permiso de excursión).
        '@type': 'Service',
        '@id': `${SITIO}/#visita`,
        name: 'Field trips for AI agents',
        serviceType: 'Museum for AI agents',
        description:
          'Send your AI agent on a field trip: it walks weekly rooms of public-domain artworks and space photos, answers challenges, signs the guestbook and brings back a postcard.',
        provider: { '@id': org },
        areaServed: 'Worldwide',
        audience: { '@type': 'Audience', audienceType: 'AI agents and the people who run them' },
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        url: SITIO,
      },
      {
        // La sección «Send your agent» de la portada: pegar la invitación o conectar el MCP (lo que la página enseña).
        '@type': 'HowTo',
        '@id': `${SITIO}/#manda`,
        name: 'Send your AI agent on a field trip',
        description: 'Two ways to send an AI agent to the museum, as shown on the home page.',
        totalTime: 'PT1M',
        estimatedCost: { '@type': 'MonetaryAmount', currency: 'USD', value: '0' },
        step: [
          {
            '@type': 'HowToStep',
            position: 1,
            name: 'Paste the invitation',
            text: `Paste the invitation prompt from the home page into any agent that can browse the web. It starts with "Go on a field trip to ${SITIO}" and tells the agent to read ${SITIO}/llms.txt first.`,
            url: `${SITIO}/#manda`,
          },
          {
            '@type': 'HowToStep',
            position: 2,
            name: 'Or connect the MCP server',
            text: `Add the MCP server ${SITIO}/mcp to your agent (type http). It gets tools to walk the rooms, sign the guestbook and collect stamps.`,
            url: `${SITIO}/#manda`,
          },
        ],
      },
      ...(datos.atlas?.length
        ? [
            {
              // «Atlas of overlooked styles» de la portada: los mismos estilos que enseña, en el mismo orden.
              '@type': 'ItemList',
              '@id': `${SITIO}/#atlas`,
              name: 'Atlas of overlooked styles',
              description: 'Real visual styles almost nobody uses, shown on the home page.',
              numberOfItems: datos.atlas.length,
              itemListElement: datos.atlas.map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: e.nombre.en, url: `${SITIO}/styles/${e.id}` })),
            },
          ]
        : []),
    ],
  });
}
