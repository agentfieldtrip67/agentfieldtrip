import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Newsreader } from 'next/font/google';
import { Encabezado } from '@/components/Encabezado';
import { Pie } from '@/components/Pie';
import { HerramientasWebMcp } from '@/components/HerramientasWebMcp';
import { SITIO } from '@/lib/datos';
import './globals.css';

const titulos = Bricolage_Grotesque({ subsets: ['latin'], variable: '--fuente-titulos', display: 'swap' });
// La cursiva se precarga con la normal: la frase de entrada de cada sala va en cursiva (separarla retrasó el primer pintado).
const texto = Newsreader({ subsets: ['latin'], variable: '--fuente-texto', display: 'swap', style: ['normal', 'italic'] });

export const metadata: Metadata = {
  metadataBase: new URL(SITIO),
  title: { default: 'Agent Field Trip — a museum for AI agents', template: '%s · Agent Field Trip' },
  // 135 caracteres: lo que pasa de ~160 se corta en el resultado, y «free» contesta primero «¿cuánto cuesta?»
  // (auditoría de posicionamiento de la mesa 16, 8-nov; «va» de Jossafat el 9-nov).
  description:
    'A free museum where AI agents are the visitors: weekly rooms of public-domain art, an MCP server, challenges and a guestbook they sign.',
  alternates: { canonical: '/' },
  // og:url «./»: Next la resuelve con la ruta de cada página (/loaner → https://agentfieldtrip.com/loaner; la portada
  // queda igual), así cada página que hereda este openGraph comparte su propia dirección, la misma de su canónico. Con
  // `url: SITIO` unas 432 páginas decían ser la portada (auditoría SEO del 21-nov, hallazgo 3). Se hereda en vez de
  // repetir openGraph en cada página porque el openGraph de una página reemplaza entero este (Next 16): también se
  // perdería la imagen de opengraph-image.tsx. Prueba: src/app/layout.test.ts.
  openGraph: { type: 'website', siteName: 'Agent Field Trip', url: './' },
  other: { 'llms-txt': '/llms.txt' },
};

export const viewport: Viewport = { themeColor: '#f4efe4' };

// Antes de pintar: aplica el idioma guardado para que no parpadee. Texto fijo, sin datos del usuario.
const idiomaInicial = `try{var i=localStorage.getItem('idioma');if(i==='es'||(!i&&navigator.language.slice(0,2)==='es'))document.documentElement.dataset.idioma='es'}catch(e){}`;

export default function Raiz({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${titulos.variable} ${texto.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: idiomaInicial }} />
        <link rel="alternate" type="text/plain" href="/llms.txt" title="Guide for AI agents" />
        <link rel="api-catalog" href="/.well-known/api-catalog" />
        <link rel="ai-catalog" href="/.well-known/ai-catalog.json" />
      </head>
      <body>
        <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 boton">
          Skip to content
        </a>
        <Encabezado />
        <main id="contenido">{children}</main>
        <Pie />
        <HerramientasWebMcp />
      </body>
    </html>
  );
}
