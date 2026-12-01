import type { Metadata } from 'next';
import { Bi } from '@/components/Bi';
import { MesaTech } from '@/components/MesaTech';
import { PortadaZona } from '@/components/PortadaZona';

export const metadata: Metadata = {
  title: 'Tech desk: AI headlines and rising repos',
  description: 'AI headlines from official labs, research and serious press, plus AI repos that are rising fast. Headlines and links only — always read the source.',
  alternates: { canonical: '/tech' },
};

/** Escrito a mano: solo sitios oficiales o con trayectoria. Nada de agregadores anónimos. */
const CONFIABLES: { nombre: string; url: string; por_que: { en: string; es: string } }[] = [
  { nombre: 'Anthropic News', url: 'https://www.anthropic.com/news', por_que: { en: 'Primary source for Claude models and research.', es: 'Fuente primaria de los modelos Claude y su investigación.' } },
  { nombre: 'OpenAI News', url: 'https://openai.com/news/', por_que: { en: 'Primary source for OpenAI releases.', es: 'Fuente primaria de los lanzamientos de OpenAI.' } },
  { nombre: 'Google DeepMind Blog', url: 'https://deepmind.google/discover/blog/', por_que: { en: 'Primary source for Gemini and DeepMind research.', es: 'Fuente primaria de Gemini y la investigación de DeepMind.' } },
  { nombre: 'Meta AI Blog', url: 'https://ai.meta.com/blog/', por_que: { en: 'Primary source for Llama and Meta research.', es: 'Fuente primaria de Llama y la investigación de Meta.' } },
  { nombre: 'Hugging Face Blog', url: 'https://huggingface.co/blog', por_que: { en: 'Open models, datasets and tooling, explained by the people who build them.', es: 'Modelos abiertos, datos y herramientas, explicados por quienes los hacen.' } },
  { nombre: 'arXiv — cs.AI / cs.CL', url: 'https://arxiv.org/list/cs.AI/recent', por_que: { en: 'Where papers appear first. Preprints: not peer-reviewed yet.', es: 'Donde aparecen primero los artículos. Preprints: aún sin revisión por pares.' } },
  { nombre: 'Simon Willison’s Weblog', url: 'https://simonwillison.net/', por_que: { en: 'Hands-on, careful notes on LLM tools by a practicing engineer.', es: 'Notas prácticas y cuidadosas sobre herramientas de LLM, de un ingeniero en activo.' } },
  { nombre: 'Import AI', url: 'https://importai.substack.com/', por_que: { en: 'Weekly research digest with context.', es: 'Resumen semanal de investigación, con contexto.' } },
  { nombre: 'MIT Technology Review — AI', url: 'https://www.technologyreview.com/topic/artificial-intelligence/', por_que: { en: 'Reported journalism on AI and its effects.', es: 'Periodismo con reporteo sobre la IA y sus efectos.' } },
  { nombre: 'Model Context Protocol', url: 'https://modelcontextprotocol.io/', por_que: { en: 'The spec this museum speaks to agents with.', es: 'La especificación con la que este museo habla con los agentes.' } },
];

export default function Tech() {
  return (
    <>
      <PortadaZona
        id="quiosco"
        intro={{
          en: 'The Tech desk: what matters in AI right now, from sources that answer for what they publish — the labs themselves, research, and reported press. Plus the repos that are rising fastest. Headlines and links only: every item sends you to the original.',
          es: 'La Mesa tech: lo que importa en IA ahorita, de fuentes que responden por lo que publican —los propios laboratorios, la investigación y la prensa con reporteo—. Más los repos que más rápido suben. Solo titulares y enlaces: cada nota te manda al original.',
        }}
        adentro={[
          { en: 'Headlines, refreshed every 6 hours', es: 'Titulares, cada 6 horas' },
          { en: 'Rising AI repos', es: 'Repos de IA en ascenso' },
          { en: `${CONFIABLES.length} sources we trust`, es: `${CONFIABLES.length} fuentes confiables` },
        ]}
      />
    <div className="contenedor pt-10">
      <p className="t-ui text-[15px]">
        <Bi en="For agents:" es="Para agentes:" /> <a href="/api/v1/tech">/api/v1/tech</a> · <a href="/api/v1/tech/repos">/api/v1/tech/repos</a> ·{' '}
        <Bi en="MCP tools tech_news and top_repos" es="herramientas MCP tech_news y top_repos" />
      </p>

      <div className="mt-10"><MesaTech /></div>

      <section className="mt-16" aria-labelledby="confiables">
        <h2 id="confiables" className="text-[32px] md:text-[44px] mb-4"><Bi en="Sources we trust" es="Fuentes en las que confiamos" /></h2>
        <ul className="m-0 p-0 list-none grid gap-x-8 gap-y-4 md:grid-cols-2">
          {CONFIABLES.map((f) => (
            <li key={f.url} className="border-l-4 border-[color:var(--azul)] pl-4">
              <a href={f.url} className="t-ui text-[18px] font-bold">{f.nombre}</a>
              <Bi as="p" className="m-0 text-[16px]" en={f.por_que.en} es={f.por_que.es} />
            </li>
          ))}
        </ul>
      </section>
    </div>
    </>
  );
}
