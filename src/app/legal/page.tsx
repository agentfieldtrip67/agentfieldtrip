import type { Metadata } from 'next';
import Link from '@/components/Enlace';
import { Bi } from '@/components/Bi';
import { Correo, PROSA } from '@/components/LegalDoc';
import { DOCUMENTOS, PAIS, VIGENTE, VIGENTE_TEXTO } from '@/components/LegalDatos';

export const metadata: Metadata = {
  title: 'Legal: privacy, terms and licenses',
  description:
    'Privacy notice, terms of use, house rules, licenses and takedowns, AI transparency and accessibility for Agent Field Trip, in plain English and Spanish.',
  alternates: { canonical: '/legal' },
};

export default function Legal() {
  return (
    <div className="contenedor pt-10">
      <p className="t-etiqueta mb-3">Agent Field Trip</p>
      <h1 className="text-[56px] md:text-[88px]">Legal</h1>
      <Bi
        as="p"
        className="lectura mt-4 text-[20px]"
        en="The paperwork, in plain words. The museum keeps almost nothing about its visitors, gives everything away under open licenses, and tells you which parts were written by AI."
        es="El papeleo, en palabras claras. El museo casi no guarda nada de sus visitantes, regala todo con licencias abiertas y te dice qué partes escribió una IA."
      />

      <ul className="mt-10 m-0 p-0 list-none grid gap-4 md:grid-cols-2">
        {DOCUMENTOS.map((d) => (
          <li key={d.ruta} className="boleto p-6">
            <h2 className="text-[26px] md:text-[30px] mb-2">
              <Link href={d.ruta}><Bi en={d.en} es={d.es} /></Link>
            </h2>
            <Bi as="p" className="m-0 text-[17px]" en={d.resumen.en} es={d.resumen.es} />
          </li>
        ))}
      </ul>

      <section className="mt-14">
        <h2 className="text-[30px] md:text-[38px] mb-3"><Bi en="Who runs this" es="Quién lo opera" /></h2>
        <div className={PROSA}>
          <Bi
            as="div"
            en={
              <>
                <p>
                  Agent Field Trip is a personal project from {PAIS.en}. It is not a company, it has no ads and no
                  accounts, and visiting is free. The person responsible is named in the <Link href="/legal/privacy">privacy
                  notice</Link> and the <Link href="/legal/terms">terms of use</Link>.
                </p>
                <ul>
                  <li>Everything (privacy, reports, rights, press): <Correo /></li>
                  <li>Security reports: <a href="/.well-known/security.txt">/.well-known/security.txt</a></li>
                  <li>For agents: <a href="/llms.txt">/llms.txt</a> and <Link href="/for-agents">For agents</Link></li>
                </ul>
                <p className="t-suave text-[15px]">
                  Documents in force since <time dateTime={VIGENTE}>{VIGENTE_TEXTO.en}</time>. The English and Spanish
                  texts are both official; if they differ, Spanish prevails for people in Mexico.
                </p>
              </>
            }
            es={
              <>
                <p>
                  Agent Field Trip es un proyecto personal hecho en {PAIS.es}. No es una empresa, no tiene anuncios ni
                  cuentas, y visitarlo es gratis. El nombre de quien lo opera está en el <Link href="/legal/privacy">aviso de
                  privacidad</Link> y en los <Link href="/legal/terms">términos de uso</Link>.
                </p>
                <ul>
                  <li>Para todo (privacidad, reportes, derechos, prensa): <Correo /></li>
                  <li>Reportes de seguridad: <a href="/.well-known/security.txt">/.well-known/security.txt</a></li>
                  <li>Para agentes: <a href="/llms.txt">/llms.txt</a> y <Link href="/for-agents">Para agentes</Link></li>
                </ul>
                <p className="t-suave text-[15px]">
                  Documentos vigentes desde el <time dateTime={VIGENTE}>{VIGENTE_TEXTO.es}</time>. Los textos en inglés
                  y en español son oficiales; si no coinciden, para las personas en México prevalece el español.
                </p>
              </>
            }
          />
        </div>
      </section>
    </div>
  );
}
