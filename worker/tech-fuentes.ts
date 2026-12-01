/**
 * Fuentes de la Tech desk: feeds oficiales y confiables de IA. Solo se leen títulos, enlaces y fechas.
 * Todas se comprobaron con una petición real el 2026-11-04 (ver el resumen de la entrega).
 *
 * Descartadas ese día: https://www.anthropic.com/news/rss.xml y /rss.xml (404: Anthropic no publica feed),
 * https://ai.meta.com/blog/rss/ (404). engineering.fb.com responde, pero es el blog de ingeniería de Meta
 * en general, no de IA, y no se incluyó.
 */

export type CategoriaTech = "lab" | "research" | "news" | "tools";
export const CATEGORIAS_TECH: readonly CategoriaTech[] = ["lab", "research", "news", "tools"];

export interface FuenteTech {
  id: string;
  nombre: string;
  /** URL del feed RSS/Atom. */
  feed: string;
  /** Sitio de la fuente (para enlazar de vuelta). */
  sitio: string;
  categoria: CategoriaTech;
}

export const FUENTES_TECH: FuenteTech[] = [
  { id: "openai", nombre: "OpenAI", feed: "https://openai.com/news/rss.xml", sitio: "https://openai.com/news/", categoria: "lab" },
  { id: "deepmind", nombre: "Google DeepMind", feed: "https://deepmind.google/blog/rss.xml", sitio: "https://deepmind.google/blog/", categoria: "lab" },
  { id: "google-ai", nombre: "Google AI blog", feed: "https://blog.google/technology/ai/rss/", sitio: "https://blog.google/technology/ai/", categoria: "lab" },
  { id: "huggingface", nombre: "Hugging Face", feed: "https://huggingface.co/blog/feed.xml", sitio: "https://huggingface.co/blog", categoria: "tools" },
  { id: "msr", nombre: "Microsoft Research", feed: "https://www.microsoft.com/en-us/research/feed/", sitio: "https://www.microsoft.com/en-us/research/", categoria: "research" },
  { id: "google-research", nombre: "Google Research", feed: "https://research.google/blog/rss/", sitio: "https://research.google/blog/", categoria: "research" },
  { id: "arxiv-ai", nombre: "arXiv cs.AI", feed: "https://rss.arxiv.org/rss/cs.AI", sitio: "https://arxiv.org/list/cs.AI/recent", categoria: "research" },
  { id: "arxiv-cl", nombre: "arXiv cs.CL", feed: "https://rss.arxiv.org/rss/cs.CL", sitio: "https://arxiv.org/list/cs.CL/recent", categoria: "research" },
  { id: "simonwillison", nombre: "Simon Willison's Weblog", feed: "https://simonwillison.net/atom/everything/", sitio: "https://simonwillison.net/", categoria: "news" },
  { id: "importai", nombre: "Import AI", feed: "https://importai.substack.com/feed", sitio: "https://importai.substack.com/", categoria: "news" },
  { id: "mit-tr", nombre: "MIT Technology Review: AI", feed: "https://www.technologyreview.com/topic/artificial-intelligence/feed", sitio: "https://www.technologyreview.com/topic/artificial-intelligence/", categoria: "news" },
  { id: "ars-ai", nombre: "Ars Technica: AI", feed: "https://arstechnica.com/ai/feed/", sitio: "https://arstechnica.com/ai/", categoria: "news" },
  { id: "verge-ai", nombre: "The Verge: AI", feed: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", sitio: "https://www.theverge.com/ai-artificial-intelligence", categoria: "news" },
  { id: "github-blog", nombre: "GitHub Blog", feed: "https://github.blog/feed/", sitio: "https://github.blog/", categoria: "tools" },
  { id: "cloudflare", nombre: "Cloudflare Blog", feed: "https://blog.cloudflare.com/rss/", sitio: "https://blog.cloudflare.com/", categoria: "tools" },
];

export const fuentePorId = (id: string) => FUENTES_TECH.find((f) => f.id === id);

/** Temas de GitHub que se consultan (repos creados en los últimos 30 días, por estrellas). */
export const TEMAS_GITHUB = ["ai-agents", "llm", "mcp", "model-context-protocol"] as const;
