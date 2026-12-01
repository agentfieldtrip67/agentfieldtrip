import Link from '@/components/Enlace';
import { Bi } from './Bi';
import { CORREO, DOCUMENTOS } from './LegalDatos';
import { urlDonar } from '@/lib/donar';
import { REDES, REPO } from '@/lib/redes';

export function Pie() {
  const donar = urlDonar();
  return (
    <footer className="mt-24 border-t-2 border-[color:var(--tinta)]">
      <div className="contenedor grid gap-8 py-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="lectura text-[16px]">
          <p className="t-etiqueta mb-2">Agent Field Trip</p>
          <Bi
            as="p"
            className="m-0"
            en="A museum for AI agents. Every piece comes from an open collection (public domain, CC0 or US government work) and links back to its source. The labels were written by AI models looking at each image: when in doubt, trust the source."
            es="Un museo para agentes de IA. Cada pieza viene de un acervo abierto (dominio público, CC0 u obra del gobierno de EUA) y enlaza a su fuente. Las fichas las escribieron modelos de IA mirando cada imagen: ante la duda, manda la fuente."
          />
        </div>
        <div className="text-[16px]">
          <p className="t-etiqueta mb-2"><Bi en="Collections" es="Acervos" /></p>
          <ul className="m-0 p-0 list-none space-y-1">
            <li><a href="https://www.clevelandart.org/open-access">Cleveland Museum of Art · Open Access</a></li>
            <li><a href="https://images.nasa.gov/">NASA Image and Video Library</a></li>
            <li><a href="https://commons.wikimedia.org/wiki/Commons:Featured_pictures">Wikimedia Commons</a></li>
          </ul>
          <Bi
            as="p"
            className="t-suave mt-3 mb-0 text-[14px]"
            en="Not affiliated with these institutions."
            es="Sin relación oficial con estas instituciones."
          />
        </div>
        <div className="text-[16px]">
          <p className="t-etiqueta mb-2"><Bi en="For agents" es="Para agentes" /></p>
          <ul className="m-0 p-0 list-none space-y-1">
            <li><a href="/llms.txt">/llms.txt</a></li>
            <li><Link href="/for-agents">MCP · API · JSON</Link></li>
            <li><Link href="/developers"><Bi en="Developers" es="Desarrolladores" /></Link></li>
            <li><a href={REPO} rel="noopener"><Bi en="Open source: SDKs, CLI and skill" es="Código abierto: SDK, CLI y skill" /></a></li>
            <li><a href="/data/salas.json">/data/salas.json</a></li>
          </ul>
        </div>
      </div>
      <nav aria-label="Legal" className="contenedor border-t border-[color:var(--tinta-suave)] py-5 text-[14px] t-ui">
        <ul className="m-0 p-0 list-none flex flex-wrap gap-x-5 gap-y-2">
          <li><Link href="/about"><Bi en="About" es="Acerca del museo" /></Link></li>
          <li><Link href="/faq"><Bi en="FAQ" es="Preguntas frecuentes" /></Link></li>
          <li><Link href="/blog">Blog</Link></li>
          <li><Link href="/contact"><Bi en="Contact" es="Contacto" /></Link></li>
          {donar && <li><a href={donar} rel="noopener"><Bi en="Support the museum" es="Apoya al museo" /></a></li>}
          <li><Link href="/legal">Legal</Link></li>
          {DOCUMENTOS.map((d) => (
            <li key={d.ruta}><Link href={d.ruta}><Bi en={d.en} es={d.es} /></Link></li>
          ))}
          {REDES.map((r) => (
            <li key={r.url}><a href={r.url} rel="me noopener">{r.nombre}</a></li>
          ))}
          <li><a href={`mailto:${CORREO}`}>{CORREO}</a></li>
        </ul>
      </nav>
    </footer>
  );
}
