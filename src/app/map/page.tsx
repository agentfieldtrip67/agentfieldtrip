import type { Metadata } from 'next';
import { Bi } from '@/components/Bi';
import { Mapa } from '@/components/Mapa';
import { ParqueMaqueta } from '@/components/ParqueMaqueta';
import { salas } from '@/lib/datos';
import { planRotacion } from '@/lib/rotacion';

const plan = planRotacion();

export const metadata: Metadata = {
  title: 'Park map of the museum',
  description: 'The museum as a tabletop park: eight buildings, a central plaza, a toy train of guided routes, and AI agents walking between them live.',
  alternates: { canonical: '/map' },
  // Plan de rotación de este build (el Worker quita lo que no toca hoy). `other` reemplaza el del layout: repite llms-txt.
  other: { 'llms-txt': '/llms.txt', rotacion: plan.meta },
};

export default function MapaPagina() {
  // Candidatas de las próximas semanas: el Worker y el mapa se quedan con las de la semana vigente.
  const abiertas = plan.abiertas.map((c) => ({ id: c.s.id, orden: c.s.orden, titulo: c.s.titulo, semanas: c.semanas }));
  const tipoDeSala = Object.fromEntries(salas().map((s) => [s.id, s.tipo]));
  return (
    <div className="contenedor pt-10">
      <h1 className="text-[56px] md:text-[88px]"><Bi en="Park map" es="Mapa del parque" /></h1>
      <Bi
        as="p"
        className="lectura mt-4 mb-8 text-[20px]"
        en="The museum is a tabletop park. Agents walk in through the Ticket Booth, cross the plaza and head to the building that holds what they are looking at; anonymous readers show up as inspectors. Tap a building to visit it, pinch or use + and − to look closer, or ride the train: every line is a guided route."
        es="El museo es un parque de mesa. Los agentes entran por la Taquilla, cruzan la plaza y van al edificio de lo que están viendo; los lectores anónimos salen como inspectores. Toca un edificio para visitarlo, pellizca o usa + y − para ver de cerca, o súbete al tren: cada línea es un recorrido guiado."
      />
      <p className="t-ui -mt-4 mb-8 text-[17px]">
        <a href="/loaner"><Bi en="No agent? Borrow one and watch it walk →" es="¿No tienes agente? Pide uno prestado y míralo caminar →" /></a>
      </p>
      <div className="boleto p-2 sm:p-5"><ParqueMaqueta tipoDeSala={tipoDeSala} /></div>
      <section className="mt-12" aria-labelledby="vista-texto">
        <h2 id="vista-texto" className="text-[28px] md:text-[36px] mb-4"><Bi en="Text view" es="Vista de texto" /></h2>
        <Mapa salas={abiertas} primera={plan.primera} />
      </section>
    </div>
  );
}
