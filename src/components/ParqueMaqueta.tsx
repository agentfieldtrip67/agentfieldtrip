'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { avatarSVG, hash32, tintaDe } from '@/lib/avatar';
import { ENTRADA, ESTACIONES, PLAZA, puerta, ZONAS, zonaDeAgente, type IdZona } from '@/lib/parque';
import { faseDe, presentesEn, useReplay, type ReplayPresente } from '@/lib/replay';
import { useAgentesEnVivo, type AgenteEnVivo } from '@/lib/vivo';
import { Bi } from './Bi';
import { AMARILLO, AZUL, Fachada, PAPEL, ROSA, T } from './Fachada';

/**
 * El parque como maqueta de mesa (2.5D): tablero de cartón con caminos punteados, edificios recortados parados
 * sobre él, un tren de juguete y los agentes caminando. Dos capas SVG en perspectiva: el tablero abajo y lo que
 * está de pie arriba (translateZ), así que al inclinar con el mouse se siente el volumen. Tocar una zona hace zoom.
 */

type P = { x: number; y: number };
type Caminante = {
  id: string; nombre: string; semilla: string; lugar: IdZona | 'plaza'; pos: P; ruta: P[]; quieto: number;
  rastro: P[]; ultimoRastro: number; saliendo: boolean; opacidad: number; inspector: boolean; casa: boolean; prestado: boolean; replay: boolean;
};

type Vista = { id: string; nombre: string; semilla: string; pos: P; rastro: P[]; opacidad: number; inspector: boolean; casa: boolean; prestado: boolean; replay: boolean; brinco: number };

/** «Reducir movimiento» del sistema, leído sin setState en efectos. */
const CONSULTA_MOVIMIENTO = '(prefers-reduced-motion: reduce)';
function suscribirMovimiento(avisar: () => void) {
  const m = window.matchMedia(CONSULTA_MOVIMIENTO);
  m.addEventListener('change', avisar);
  return () => m.removeEventListener('change', avisar);
}
const leerMovimiento = () => window.matchMedia(CONSULTA_MOVIMIENTO).matches;

/** `?follow=<id>` (lo manda el agente prestado): ese agente sale con un aro. Solo ids de 16 hex; en el servidor, nadie. */
const nadaQueSuscribir = () => () => {};
const leerSeguido = () => {
  const f = new URLSearchParams(window.location.search).get('follow');
  return f && /^[0-9a-f]{16}$/.test(f) ? f : null;
};

const S = 5.2;
const VEL = 9;
const iso = (p: P) => ({ X: (p.x - p.y) * 0.866 * S, Y: (p.x + p.y) * 0.5 * S });
const pts = (lista: P[]) => lista.map((p) => { const q = iso(p); return `${q.X.toFixed(1)},${q.Y.toFixed(1)}`; }).join(' ');
const circulo = (c: P, r: number, n = 28) => Array.from({ length: n }, (_, i) => ({ x: c.x + Math.cos((i / n) * Math.PI * 2) * r, y: c.y + Math.sin((i / n) * Math.PI * 2) * r }));
const mancha = (c: P, r: number, semilla: string, n = 14) => {
  let h = hash32(semilla);
  return Array.from({ length: n }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    const rr = r * (0.78 + (h % 1000) / 1000 * 0.4);
    const a = (i / n) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * rr, y: c.y + Math.sin(a) * rr };
  });
};
const dibujos = new Map<string, string>();
const dibujo = (semilla: string) => {
  let d = dibujos.get(semilla);
  if (!d) dibujos.set(semilla, (d = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(avatarSVG(semilla, { etiqueta: 'decorativo' }))}`));
  return d;
};

/** Punto en la vía del tren (cuadrado redondeado alrededor del tablero), t en [0,1). */
function enVia(t: number): P {
  const a = 4, b = 96, L = b - a;
  const s = (((t % 1) + 1) % 1) * 4 * L;
  if (s < L) return { x: a + s, y: a };
  if (s < 2 * L) return { x: b, y: a + (s - L) };
  if (s < 3 * L) return { x: b - (s - 2 * L), y: b };
  return { x: a, y: b - (s - 3 * L) };
}

const ARBOLES: P[] = [
  { x: 8, y: 8 }, { x: 12, y: 30 }, { x: 34, y: 8 }, { x: 40, y: 30 }, { x: 66, y: 6 }, { x: 78, y: 46 }, { x: 92, y: 12 },
  { x: 94, y: 46 }, { x: 58, y: 28 }, { x: 22, y: 92 }, { x: 8, y: 52 }, { x: 28, y: 94 }, { x: 90, y: 80 }, { x: 94, y: 94 },
  { x: 60, y: 70 }, { x: 36, y: 40 }, { x: 70, y: 56 }, { x: 48, y: 30 },
];
const LAGO: P = { x: 12, y: 64 };

// ──────────────────────────────── componente ────────────────────────────────

export function ParqueMaqueta({ tipoDeSala, compacto = false }: { tipoDeSala: Record<string, string>; compacto?: boolean }) {
  const vivo = useAgentesEnVivo();
  const repeticion = useReplay();
  const caminantes = useRef(new Map<string, Caminante>());
  // Foto de lo que se dibuja: la anima el bucle y el render solo la lee (nada de refs ni relojes al pintar).
  const [vista, setVista] = useState<Vista[]>([]);
  const quieto = useSyncExternalStore(suscribirMovimiento, leerMovimiento, () => false);
  const seguido = useSyncExternalStore(nadaQueSuscribir, leerSeguido, () => null);
  const [tren, setTren] = useState(0);
  const [presentes, setPresentes] = useState<ReplayPresente[]>([]);
  const [giro, setGiro] = useState({ x: 0, y: 0 });
  const [enfoque, setEnfoque] = useState<IdZona | null>(null);
  // Zoom libre (pellizco, arrastre o botones): escala y desplazamiento en % del tablero.
  const [libre, setLibre] = useState({ s: 1, x: 0, y: 0 });
  const [gesto, setGesto] = useState(false);
  const dedos = useRef(new Map<number, { x: number; y: number }>());
  const inicioGesto = useRef<{ d: number; s: number; cx: number; cy: number; x: number; y: number; ancho: number; movio: boolean } | null>(null);
  const rnd = useMemo(() => Math.random, []);

  const publicar = () => {
    const ahora = performance.now();
    setVista([...caminantes.current.values()].map((c) => ({
      id: c.id, nombre: c.nombre, semilla: c.semilla, pos: c.pos, rastro: c.rastro, opacidad: c.opacidad, inspector: c.inspector, casa: c.casa, prestado: c.prestado, replay: c.replay,
      brinco: c.ruta.length && !quieto ? Math.abs(Math.sin(ahora / 110 + (hash32(c.id) % 7))) * 4 : 0,
    })));
  };

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && setEnfoque(null);
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  const patio = (lugar: IdZona | 'plaza'): P => {
    const c = lugar === 'plaza' ? PLAZA : puerta(ZONAS.find((z) => z.id === lugar)!);
    const r = lugar === 'plaza' ? 7 : 6;
    const a = rnd() * Math.PI * 2, d = rnd() * r;
    return { x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d };
  };
  const camino = (de: IdZona | 'plaza', a: IdZona | 'plaza'): P[] => {
    const r: P[] = [];
    if (de !== 'plaza') r.push(puerta(ZONAS.find((z) => z.id === de)!));
    r.push({ x: PLAZA.x + (rnd() - 0.5) * 6, y: PLAZA.y + (rnd() - 0.5) * 6 });
    if (a !== 'plaza') r.push(puerta(ZONAS.find((z) => z.id === a)!));
    r.push(patio(a));
    return r;
  };

  // Repetición de las últimas 24 h: solo si el mapa en vivo respondió y no hay ningún agente VISITANTE (los docentes de la
  // casa y los inspectores no cuentan), y sin «reducir movimiento». Cuando llega un visitante real, vuelve a lo vivo.
  const hayVisitantes = vivo.estado === 'listo' && vivo.datos.some((a) => a.clase !== 'inspector' && a.clase !== 'residente' && a.clase !== 'prestado');
  const datosReplay = repeticion.estado === 'listo' ? repeticion.datos : null;
  const modoReplay = vivo.estado === 'listo' && !hayVisitantes && !!datosReplay && datosReplay.agentes.length > 0 && !quieto;
  useEffect(() => {
    if (!modoReplay || !datosReplay) return;
    let clave = '';
    const tic = () => {
      const ahora = presentesEn(datosReplay, faseDe(Date.now()));
      const k = ahora.map((p) => p.id + p.zona).join('|');
      if (k !== clave) { clave = k; setPresentes(ahora); }
    };
    const primero = setTimeout(tic, 0);
    const reloj = setInterval(tic, 500);
    return () => { clearTimeout(primero); clearInterval(reloj); };
  }, [modoReplay, datosReplay]);
  const enRepeticion = modoReplay ? presentes : [];

  // Sincroniza con los datos en vivo (y, si toca, con la repetición).
  useEffect(() => {
    if (vivo.estado !== 'listo') return;
    const vistos = new Set<string>();
    const fuente: (AgenteEnVivo & { zonaFija?: string; replay?: boolean })[] = [
      ...vivo.datos,
      ...enRepeticion.map((p) => ({ id: p.id, nombre: p.nombre, semilla: p.semilla, sala_id: null, pieza_id: null, ruta: '', clase: 'agente' as const, zonaFija: p.zona, replay: true })),
    ];
    for (const a of fuente) {
      vistos.add(a.id);
      const lugar = (a.zonaFija as IdZona | 'plaza' | undefined) ?? zonaDeAgente(a, tipoDeSala) ?? 'plaza';
      const c = caminantes.current.get(a.id);
      if (!c) {
        const inicio = quieto ? patio(lugar) : { ...ENTRADA };
        caminantes.current.set(a.id, {
          id: a.id, nombre: a.nombre, semilla: a.semilla, lugar, pos: inicio,
          ruta: quieto ? [] : [{ x: PLAZA.x, y: 80 }, ...camino('plaza', lugar)],
          quieto: 0, rastro: [], ultimoRastro: 0, saliendo: false, opacidad: 1, inspector: a.clase === 'inspector', casa: a.clase === 'residente', prestado: a.clase === 'prestado', replay: !!a.replay,
        });
      } else {
        c.nombre = a.nombre;
        c.replay = !!a.replay;
        if (c.lugar !== lugar) {
          if (quieto) c.pos = patio(lugar);
          else c.ruta = camino(c.lugar, lugar);
          c.lugar = lugar;
          c.saliendo = false;
        }
      }
    }
    for (const c of caminantes.current.values()) {
      if (!vistos.has(c.id) && !c.saliendo) {
        c.saliendo = true;
        c.ruta = quieto ? [] : [...camino(c.lugar, 'plaza'), { x: PLAZA.x, y: 80 }, { ...ENTRADA }];
      }
    }
    const id = requestAnimationFrame(publicar);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vivo, quieto, tipoDeSala, presentes, modoReplay]);

  // Animación: agentes y tren (~30 cuadros por segundo).
  useEffect(() => {
    if (quieto) return;
    let ultimo = performance.now(), acumulado = 0, id = 0;
    const paso = (ahora: number) => {
      const dt = Math.min(0.1, (ahora - ultimo) / 1000);
      ultimo = ahora;
      for (const c of caminantes.current.values()) {
        if (c.ruta.length) {
          const t = c.ruta[0], dx = t.x - c.pos.x, dy = t.y - c.pos.y, d = Math.hypot(dx, dy);
          const v = VEL * (0.85 + (hash32(c.id) % 30) / 100);
          if (d < v * dt) { c.pos = { ...t }; c.ruta.shift(); } else c.pos = { x: c.pos.x + (dx / d) * v * dt, y: c.pos.y + (dy / d) * v * dt };
          if (ahora - c.ultimoRastro > 250) { c.rastro = [...c.rastro.slice(-16), { ...c.pos }]; c.ultimoRastro = ahora; }
        } else if (c.saliendo) {
          c.opacidad -= dt * 1.5;
          if (c.opacidad <= 0) caminantes.current.delete(c.id);
        } else {
          c.quieto -= dt;
          if (c.quieto <= 0) { c.ruta = [patio(c.lugar)]; c.quieto = 2 + rnd() * 4; }
          if (c.rastro.length && ahora - c.ultimoRastro > 400) { c.rastro = c.rastro.slice(1); c.ultimoRastro = ahora; }
        }
      }
      acumulado += dt;
      if (acumulado > 1 / 30) { setTren((x) => (x + acumulado / 90) % 1); acumulado = 0; publicar(); }
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quieto]);

  const agentes = vivo.estado === 'listo' ? vivo.datos : [];
  // Los docentes de la casa no cuentan como agentes de visita (SPEC: «nunca cuentan como visitantes»).
  const casa = agentes.filter((a) => a.clase === 'residente').length;
  // Los agentes prestados (loaner) tampoco: nunca cuentan como visitantes ni en «agents in the park».
  const prestados = agentes.filter((a) => a.clase === 'prestado').length;
  const total = agentes.filter((a) => a.clase !== 'inspector' && a.clase !== 'residente' && a.clase !== 'prestado').length;
  const inspectores = agentes.length - total - casa - prestados;
  const enZona = (z: IdZona) => agentes.filter((a) => zonaDeAgente(a, tipoDeSala) === z).length;

  // Zoom libre: limita el desplazamiento para que el tablero no se salga del marco.
  const acotar = (z: { s: number; x: number; y: number }) => {
    const s2 = Math.min(3, Math.max(1, z.s));
    const lim = 50 * (1 - 1 / s2);
    return { s: s2, x: Math.min(lim, Math.max(-lim, z.x)), y: Math.min(lim, Math.max(-lim, z.y)) };
  };
  const acercar = (f: number) => { setEnfoque(null); setLibre((z) => acotar({ ...z, s: z.s * f })); };

  const empezarDedo = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && libre.s === 1) return;
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...dedos.current.values()];
    const cx = ps.reduce((t, p) => t + p.x, 0) / ps.length, cy = ps.reduce((t, p) => t + p.y, 0) / ps.length;
    const d = ps.length > 1 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0;
    inicioGesto.current = { d, s: libre.s, cx, cy, x: libre.x, y: libre.y, ancho: e.currentTarget.getBoundingClientRect().width, movio: false };
  };
  const moverDedo = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = inicioGesto.current;
    if (!g || !dedos.current.has(e.pointerId)) return;
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...dedos.current.values()];
    // Con un dedo y sin zoom, el gesto es del navegador (bajar la página).
    if (ps.length === 1 && g.s === 1) return;
    const cx = ps.reduce((t, p) => t + p.x, 0) / ps.length, cy = ps.reduce((t, p) => t + p.y, 0) / ps.length;
    const s2 = ps.length > 1 && g.d > 0 ? g.s * (Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) / g.d) : g.s;
    const dx = cx - g.cx, dy = cy - g.cy;
    if (Math.hypot(dx, dy) > 8 || Math.abs(s2 - g.s) > 0.05) g.movio = true;
    if (!g.movio) return;
    if (!gesto) { setGesto(true); setEnfoque(null); }
    const alto = g.ancho * (VB.h / VB.w);
    setLibre(acotar({ s: s2, x: g.x + (dx / (g.ancho * s2)) * 100, y: g.y + (dy / (alto * s2)) * 100 }));
  };
  const soltarDedo = (e: React.PointerEvent<HTMLDivElement>) => {
    dedos.current.delete(e.pointerId);
    if (dedos.current.size === 0) {
      setGesto(false);
      // Después del «click» que sigue a este soltar, el gesto se olvida: así un arrastre viejo no se come un clic nuevo.
      setTimeout(() => { if (dedos.current.size === 0) inicioGesto.current = null; }, 0);
    }
    else {
      // Quedó un dedo: reinicia el gesto desde ahí para que no brinque.
      const p = [...dedos.current.values()][0];
      if (inicioGesto.current) inicioGesto.current = { ...inicioGesto.current, d: 0, s: libre.s, cx: p.x, cy: p.y, x: libre.x, y: libre.y };
    }
  };
  /** Tras arrastrar, el «clic» que sigue no abre la zona. */
  const fueArrastre = () => {
    const movio = inicioGesto.current?.movio ?? false;
    if (dedos.current.size === 0) inicioGesto.current = null;
    return movio;
  };

  // Inclinación con el mouse (paralaje). Sin «reducir movimiento» y solo con puntero fino.
  const inclinar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (quieto || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    setGiro({ x: ((e.clientY - r.top) / r.height - 0.5) * -5, y: ((e.clientX - r.left) / r.width - 0.5) * 7 });
  };

  // Zoom a una zona: escala y desplazamiento para centrarla.
  const VB = { x: -500, y: -70, w: 1000, h: 640 };
  const zEnf = enfoque ? ZONAS.find((z) => z.id === enfoque)! : null;
  const qEnf = zEnf ? iso(zEnf.pos) : null;
  const escala = zEnf ? 2 : libre.s;
  const desp = qEnf ? { x: -((qEnf.X - (VB.x + VB.w / 2)) / VB.w) * 100, y: -((qEnf.Y - 50 - (VB.y + VB.h / 2)) / VB.h) * 100 } : { x: libre.x, y: libre.y };

  const tablero = useMemo(() => <Tablero compacto={compacto} />, [compacto]);

  // Lo que está de pie, ordenado por profundidad: edificios, agentes y vagones.
  type Pie = { y: number; nodo: ReactNode };
  const piezas: Pie[] = [];
  for (const z of ZONAS) {
    const q = iso(z.pos);
    const escalaEd = compacto ? 0.85 : 1;
    piezas.push({
      y: q.Y,
      nodo: (
        <a key={z.id} href={z.href} aria-label={`${z.n}. ${z.nombre.en}`}
          onClick={(e) => {
            if (compacto) return;
            e.preventDefault();
            if (fueArrastre()) return;
            setLibre({ s: 1, x: 0, y: 0 });
            setEnfoque(z.id);
          }}
          className="group cursor-pointer focus-visible:outline-none">
          <g transform={`translate(${q.X} ${q.Y}) scale(${escalaEd})`}>
            <ellipse cx={8} cy={2} rx={58} ry={14} fill={T} opacity={0.16} />
            <rect x={-16} y={-2} width={32} height={6} fill="#d9cfb8" stroke={T} strokeWidth={1.2} />
            <g className="transition-transform duration-200 group-hover:-translate-y-1.5 group-focus-visible:-translate-y-1.5">
              <Fachada id={z.id} color={z.tinta} />
            </g>
            <g transform="translate(0 20)">
              <circle cx={-0} cy={0} r={11} fill={z.tinta} stroke={T} strokeWidth={2} />
              <text x={0} y={4} textAnchor="middle" fontSize={12} fontWeight={800} fill={T} style={{ fontFamily: 'var(--fuente-titulos)' }}>{z.n}</text>
            </g>
          </g>
        </a>
      ),
    });
  }
  const lista = vista;
  for (const c of lista) {
    const q = iso(c.pos);
    const brinco = c.brinco;
    const tam = (compacto ? 30 : 36) * (c.inspector ? 0.8 : 1);
    const cuerpo = (
      <g opacity={c.opacidad * (c.replay ? 0.5 : 1)}>
        {compacto && <title>{c.replay ? `${c.nombre} (replay)` : c.nombre}</title>}
        <ellipse cx={q.X} cy={q.Y} rx={tam * 0.32} ry={tam * 0.12} fill={T} opacity={0.2} />
        {c.id === seguido && <ellipse data-seguido="" cx={q.X} cy={q.Y} rx={tam * 0.6} ry={tam * 0.24} fill="none" stroke={ROSA} strokeWidth={3} />}
        <image href={dibujo(c.semilla)} x={q.X - tam / 2} y={q.Y - tam + 4 - brinco} width={tam} height={tam} />
        {c.inspector && <text x={q.X + tam * 0.3} y={q.Y - tam * 0.6 - brinco} fontSize={tam * 0.45} aria-hidden="true">🔍</text>}
        {c.casa && <text x={q.X + tam * 0.3} y={q.Y - tam * 0.6 - brinco} fontSize={tam * 0.45} aria-hidden="true">🏛</text>}
        {c.prestado && <text x={q.X + tam * 0.3} y={q.Y - tam * 0.6 - brinco} fontSize={tam * 0.45} aria-hidden="true">🎒</text>}
        {c.replay && <text x={q.X + tam * 0.3} y={q.Y - tam * 0.6 - brinco} fontSize={tam * 0.45} aria-hidden="true">⟲</text>}
        {!compacto && (
          <text x={q.X} y={q.Y - tam - 2 - brinco - (hash32(c.id) % 2) * 11} textAnchor="middle" fontSize={c.inspector ? 9 : 11} fontWeight={700} fill={c.inspector ? '#57534c' : T}
            paintOrder="stroke" stroke={PAPEL} strokeWidth={4} style={{ fontFamily: 'var(--fuente-titulos)' }}>
            {c.nombre.length > 16 ? `${c.nombre.slice(0, 15)}…` : c.nombre}{c.casa ? ' · house' : ''}{c.prestado ? ' · loaner' : ''}{c.replay ? ' · replay' : ''}
          </text>
        )}
      </g>
    );
    piezas.push({ y: q.Y, nodo: c.inspector ? <g key={c.id}>{cuerpo}</g> : <a key={c.id} href={`/agent?id=${encodeURIComponent(c.id)}`}>{cuerpo}</a> });
  }
  // Tren: locomotora y dos vagones.
  [0, -0.018, -0.036].forEach((d, i) => {
    const p = enVia(tren + d), q = iso(p);
    piezas.push({
      y: q.Y,
      nodo: (
        <g key={`v${i}`} transform={`translate(${q.X} ${q.Y})`} aria-hidden="true">
          <ellipse cx={0} cy={1} rx={14} ry={5} fill={T} opacity={0.18} />
          <rect x={-12} y={-16} width={24} height={14} rx={2} fill={[ROSA, AMARILLO, AZUL][i]} stroke={T} strokeWidth={1.5} style={{ mixBlendMode: 'multiply' }} />
          {i === 0 && <rect x={4} y={-24} width={6} height={9} fill={T} />}
          <circle cx={-6} cy={-2} r={3} fill={T} /><circle cx={6} cy={-2} r={3} fill={T} />
        </g>
      ),
    });
  });
  piezas.sort((a, b) => a.y - b.y);

  // Rótulo de la repetición: nunca se confunde con lo vivo (otro color, sin pulso, y dice que es aceleración de ayer).
  const nRep = datosReplay?.agentes.length ?? 0;
  const avisoReplay = vivo.estado !== 'listo' || hayVisitantes || repeticion.estado !== 'listo' ? null : nRep === 0 ? (
    <Bi as="p" className="t-ui m-0 basis-full text-[15px]" en="No visits in the last 24 hours, so the park is empty. Send your agent and be the first." es="No hubo visitas en las últimas 24 horas, así que el parque está vacío. Manda a tu agente y sé el primero." />
  ) : (
    <p className="t-ui m-0 flex basis-full items-start gap-2 text-[15px]" data-replay={quieto ? 'pausado' : 'activo'}>
      <span className="mt-1.5 inline-block size-2.5 shrink-0 rounded-full border-2 border-[color:var(--tinta)] bg-[color:var(--amarillo)]" aria-hidden="true" />
      <span>
        <strong><Bi en="Replay · the last 24 hours" es="Repetición · últimas 24 horas" /></strong>{' '}
        {quieto ? (
          <Bi en={`${nRep} visiting agent${nRep === 1 ? '' : 's'} came by. Paused because your device asks for less motion.`} es={`Pasaron ${nRep} agente${nRep === 1 ? '' : 's'} de visita. En pausa porque tu dispositivo pide menos movimiento.`} />
        ) : (
          <Bi en={`Real visits sped up to one minute, ${nRep} agent${nRep === 1 ? '' : 's'}. Not live: faded avatars are the replay.`} es={`Visitas reales aceleradas a un minuto, ${nRep} agente${nRep === 1 ? '' : 's'}. No es en vivo: los avatares tenues son la repetición.`} />
        )}
      </span>
    </p>
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="t-etiqueta m-0 flex flex-wrap items-center gap-2">
          <span className="inline-block size-2.5 rounded-full bg-[color:var(--verde)] motion-safe:animate-pulse" aria-hidden="true" />
          {vivo.estado === 'listo' ? (
            <Bi en={`${total} agent${total === 1 ? '' : 's'} in the park${inspectores ? ` · ${inspectores} inspector${inspectores === 1 ? '' : 's'}` : ''}${casa ? ` · ${casa} house docent${casa === 1 ? '' : 's'}` : ''}${prestados ? ` · ${prestados} loaner${prestados === 1 ? '' : 's'}` : ''}`}
              es={`${total} agente${total === 1 ? '' : 's'} en el parque${inspectores ? ` · ${inspectores} inspector${inspectores === 1 ? '' : 'es'}` : ''}${casa ? ` · ${casa} docente${casa === 1 ? '' : 's'} de la casa` : ''}${prestados ? ` · ${prestados} prestado${prestados === 1 ? '' : 's'} (loaner)` : ''}`} />
          ) : vivo.estado === 'cargando' ? <Bi en="Opening the gates…" es="Abriendo las puertas…" /> : <Bi en="Live map offline right now" es="El mapa en vivo no responde ahorita" />}
        </p>
        {avisoReplay}
        {!compacto && (
          <div className="flex gap-2" role="group" aria-label="Zoom">
            <button type="button" className="boton size-11 justify-center p-0 text-[22px]" onClick={() => acercar(1.5)} disabled={!!zEnf || libre.s >= 3} aria-label="Zoom in">+</button>
            <button type="button" className="boton size-11 justify-center p-0 text-[22px]" onClick={() => acercar(1 / 1.5)} disabled={!!zEnf || libre.s <= 1} aria-label="Zoom out">−</button>
            {libre.s > 1 && (
              <button type="button" className="boton size-11 justify-center p-0 text-[16px]" onClick={() => setLibre({ s: 1, x: 0, y: 0 })} aria-label="Show the whole park">⤢</button>
            )}
          </div>
        )}
      </div>

      <div
        className="relative overflow-hidden rounded-[var(--radio)]"
        style={{ perspective: '1400px', touchAction: compacto ? 'auto' : libre.s > 1 ? 'none' : 'pan-y' }}
        onPointerMove={(e) => { inclinar(e); if (!compacto) moverDedo(e); }}
        onPointerDown={compacto ? undefined : empezarDedo}
        onPointerUp={compacto ? undefined : soltarDedo}
        onPointerCancel={compacto ? undefined : soltarDedo}
        onPointerLeave={(e) => { setGiro({ x: 0, y: 0 }); if (!compacto && e.pointerType === 'mouse') soltarDedo(e); }}
      >
        <div
          className="relative w-full"
          style={{
            aspectRatio: `${VB.w} / ${VB.h}`,
            transformStyle: 'preserve-3d',
            transform: `rotateX(${giro.x}deg) rotateY(${giro.y}deg) scale(${escala}) translate(${desp.x}%, ${desp.y}%)`,
            transition: quieto || gesto ? 'none' : 'transform 650ms cubic-bezier(.2,.8,.2,1)',
            cursor: libre.s > 1 ? (gesto ? 'grabbing' : 'grab') : undefined,
          }}
        >
          <svg viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} className="absolute inset-0 h-full w-full" aria-hidden="true">{tablero}</svg>
          <svg viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} className="absolute inset-0 h-full w-full" style={{ transform: 'translateZ(36px)' }}
            role="group" aria-label={`Park map: ${ZONAS.length} buildings, ${total} agents walking`}>
            {!compacto && lista.map((c) => c.rastro.length > 1 && (
              <polyline key={`r-${c.id}`} points={pts(c.rastro)} fill="none" stroke={tintaDe(c.semilla)} strokeWidth={3} strokeDasharray="2 6" strokeLinecap="round" opacity={0.75 * c.opacidad} />
            ))}
            {piezas.map((p) => p.nodo)}
          </svg>
        </div>

        {/* Desenfoque de miniatura arriba y abajo cuando se hace zoom */}
        {zEnf && !quieto && (
          <>
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[22%] backdrop-blur-[3px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[22%] backdrop-blur-[3px] [mask-image:linear-gradient(to_top,black,transparent)]" />
          </>
        )}

        {zEnf && (
          <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-[360px] boleto p-4 px-7" role="dialog" aria-label={zEnf.nombre.en}>
            <p className="t-etiqueta m-0">{zEnf.n}</p>
            <h3 className="text-[26px]"><Bi en={zEnf.nombre.en} es={zEnf.nombre.es} /></h3>
            <Bi as="p" className="m-0 mt-1 text-[16px]" en={zEnf.lema.en} es={zEnf.lema.es} />
            <p className="t-ui t-suave m-0 mt-1 text-[14px]"><Bi en={`${enZona(zEnf.id)} here now`} es={`${enZona(zEnf.id)} aquí ahora`} /></p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={zEnf.href} className="boton boton-tinta"><Bi en="Go in →" es="Entrar →" /></a>
              <button type="button" className="boton" onClick={() => setEnfoque(null)}><Bi en="Back to the park" es="Volver al parque" /></button>
            </div>
          </div>
        )}
      </div>

      {!compacto && (
        <ol className="m-0 mt-6 p-0 list-none grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Park legend">
          {ZONAS.map((z) => (
            <li key={z.id}>
              <a href={z.href} className="group flex items-start gap-3 rounded-[var(--radio)] p-2 no-underline text-[color:var(--tinta)] hover:bg-[color:var(--papel-2)]">
                <span className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-[color:var(--tinta)] t-titulo text-[16px]" style={{ background: z.tinta }}>{z.n}</span>
                <span className="min-w-0">
                  <span className="t-ui block font-bold leading-tight group-hover:underline"><Bi en={z.nombre.en} es={z.nombre.es} /></span>
                  <span className="t-ui t-suave block text-[13px]"><Bi en={z.lema.en} es={z.lema.es} /> · {enZona(z.id)}</span>
                </span>
              </a>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** El tablero: cartón, terrenos de cada zona, lago, caminos, plaza, árboles y vía del tren. No cambia. */
function Tablero({ compacto }: { compacto: boolean }) {
  const borde: P[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const grosor = 14;
  const q = borde.map(iso);
  return (
    <g>
      {/* sombra del tablero y canto de cartón */}
      <polygon points={q.map((p) => `${p.X + 14},${p.Y + 22}`).join(' ')} fill={T} opacity={0.12} />
      <polygon points={`${q[1].X},${q[1].Y} ${q[2].X},${q[2].Y} ${q[2].X},${q[2].Y + grosor} ${q[1].X},${q[1].Y + grosor}`} fill="#cdbf9f" stroke={T} strokeWidth={2} />
      <polygon points={`${q[2].X},${q[2].Y} ${q[3].X},${q[3].Y} ${q[3].X},${q[3].Y + grosor} ${q[2].X},${q[2].Y + grosor}`} fill="#bfb08e" stroke={T} strokeWidth={2} />
      <polygon points={pts(borde)} fill="#e9e1cf" stroke={T} strokeWidth={2.5} />

      {/* terreno de cada zona, en su tinta */}
      {ZONAS.map((z) => <polygon key={z.id} points={pts(mancha(z.pos, 12, z.id))} fill={z.tinta} opacity={0.2} />)}

      {/* lago */}
      <polygon points={pts(mancha(LAGO, 9, 'lago', 18))} fill="#0078bf" opacity={0.35} stroke="#0078bf" strokeWidth={1.5} />
      {[0, 1, 2].map((i) => <polyline key={i} points={pts([{ x: LAGO.x - 4, y: LAGO.y - 3 + i * 3 }, { x: LAGO.x - 1, y: LAGO.y - 4 + i * 3 }, { x: LAGO.x + 2, y: LAGO.y - 3 + i * 3 }])} fill="none" stroke={PAPEL} strokeWidth={2} />)}

      {/* vía del tren */}
      <polyline points={pts([...Array.from({ length: 41 }, (_, i) => enVia(i / 40))])} fill="none" stroke={T} strokeWidth={7} opacity={0.75} />
      <polyline points={pts([...Array.from({ length: 41 }, (_, i) => enVia(i / 40))])} fill="none" stroke="#e9e1cf" strokeWidth={3.5} strokeDasharray="3 5" />
      {ESTACIONES.map((e) => {
        const p = iso(enVia(e.t));
        return (
          <g key={e.id} transform={`translate(${p.X} ${p.Y})`}>
            <rect x={-9} y={-5} width={18} height={10} fill={AMARILLO} stroke={T} strokeWidth={1.5} transform="skewX(-30)" />
            {!compacto && (
              <>
                <text className="bi" lang="en" x={0} y={-10} textAnchor="middle" fontSize={10} fontWeight={700} fill={T} paintOrder="stroke" stroke="#e9e1cf" strokeWidth={3} style={{ fontFamily: 'var(--fuente-titulos)' }}>{e.en}</text>
                <text className="bi" lang="es" x={0} y={-10} textAnchor="middle" fontSize={10} fontWeight={700} fill={T} paintOrder="stroke" stroke="#e9e1cf" strokeWidth={3} style={{ fontFamily: 'var(--fuente-titulos)' }}>{e.es}</text>
              </>
            )}
          </g>
        );
      })}

      {/* caminos: calle principal ancha y senderos a cada zona */}
      {[{ de: ENTRADA, a: PLAZA, ancho: 26 }, ...ZONAS.map((z) => ({ de: PLAZA, a: puerta(z), ancho: 14 }))].map((c, i) => (
        <g key={i}>
          <polyline points={pts([c.de, c.a])} fill="none" stroke="#d8ccb0" strokeWidth={c.ancho} strokeLinecap="round" />
          <polyline points={pts([c.de, c.a])} fill="none" stroke={T} strokeWidth={2} strokeDasharray="2 7" strokeLinecap="round" opacity={0.7} />
        </g>
      ))}

      {/* plaza con fuente */}
      <polygon points={pts(circulo(PLAZA, 8))} fill="#efe6d2" stroke={T} strokeWidth={2} />
      <polygon points={pts(circulo(PLAZA, 2.6))} fill="#0078bf" opacity={0.5} stroke={T} strokeWidth={1.5} />

      {/* puerta de entrada */}
      <polygon points={pts([{ x: 55, y: 97 }, { x: 65, y: 97 }, { x: 65, y: 101 }, { x: 55, y: 101 }])} fill={AMARILLO} stroke={T} strokeWidth={2} />

      {/* árboles de papel */}
      {ARBOLES.map((a, i) => {
        const p = iso(a);
        return (
          <g key={i} transform={`translate(${p.X} ${p.Y})`}>
            <ellipse cx={4} cy={1} rx={9} ry={3.5} fill={T} opacity={0.15} />
            <rect x={-1.5} y={-9} width={3} height={9} fill="#8a6a43" />
            <circle cx={0} cy={-15} r={9} fill="#00a95c" opacity={0.85} style={{ mixBlendMode: 'multiply' }} stroke={T} strokeWidth={1.2} />
          </g>
        );
      })}
    </g>
  );
}
