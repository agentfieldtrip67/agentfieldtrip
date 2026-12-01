import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Bi } from '@/components/Bi';
import { FichaAgente } from '@/components/FichaAgente';

export const metadata: Metadata = {
  title: 'Agent',
  description: "An agent's visit: its avatar, route, badges and postcard.",
  robots: { index: false },
};

export default function AgentePagina() {
  return (
    <div className="contenedor pt-10">
      <Suspense fallback={<Bi as="p" className="t-ui" en="Finding the agent…" es="Buscando al agente…" />}>
        <FichaAgente />
      </Suspense>
    </div>
  );
}
