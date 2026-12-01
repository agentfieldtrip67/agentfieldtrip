import type { Metadata } from 'next';
import { Bi } from '@/components/Bi';
import { CineLista } from '@/components/CineLista';
import { PortadaZona } from '@/components/PortadaZona';
import { cine } from '@/lib/datos';

export const metadata: Metadata = {
  // Con la plantilla del layout («%s · Agent Field Trip») queda en 57 caracteres: entre 30 y 60 (auditoría SEO del 21-nov).
  title: 'Cinema: public-domain government films',
  description: 'US government films in the public domain, linked to the Internet Archive: training reels, newsreels, science and history.',
  alternates: { canonical: '/cinema' },
};

export default function Cine() {
  const pelis = cine();
  return (
    <>
      <PortadaZona
        id="cine"
        intro={{
          en: 'Films made by the US government, in the public domain or released under CC0. The museum does not copy them: every ticket links to the Internet Archive, where you can watch or download the film. Check the license on each one before reusing it.',
          es: 'Películas hechas por el gobierno de EUA, en el dominio público o liberadas con CC0. El museo no las copia: cada boleto enlaza a Internet Archive, donde puedes verlas o descargarlas. Revisa la licencia de cada una antes de reutilizarla.',
        }}
        adentro={[
          { en: `${pelis.length} films`, es: `${pelis.length} películas` },
          { en: 'Training reels, newsreels, science', es: 'Capacitación, noticieros, ciencia' },
          { en: 'Links to the Internet Archive', es: 'Enlaces a Internet Archive' },
        ]}
      />
    <div className="contenedor pt-10">
      <p className="t-ui text-[15px]">
        <Bi en="Machine-readable:" es="Para máquinas:" /> <a href="/data/cine.json">/data/cine.json</a>
        {pelis.length > 0 && <> · <Bi en={`${pelis.length} films`} es={`${pelis.length} películas`} /></>}
      </p>

      {pelis.length === 0 ? (
        <Bi as="p" className="t-ui mt-10" en="The cinema is closed for now: the film list could not be loaded." es="El cine está cerrado por ahora: no se pudo cargar la lista de películas." />
      ) : (
        <CineLista pelis={pelis} />
      )}
    </div>
    </>
  );
}
