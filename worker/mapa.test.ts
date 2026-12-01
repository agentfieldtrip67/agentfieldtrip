import { beforeEach, describe, expect, it } from "vitest";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import { agenteDeActividad, avisarMovimiento, conectarWs, escribirAE, estadoVivo, reiniciarAvisos } from "./en-vivo";
import { registrarActividad } from "./identidad";
import { reiniciarLimites } from "./limites";
import {
  EstadoMapa, INACTIVO_MS, MAX_ESTADO, MAX_SEGUIDOS, agenteNombrado, inspectorDe, lugarDeRuta, toca, type Almacen, type AgenteMapa,
} from "./mapa-logica";
import type { Env, Identidad } from "./tipos";

const T0 = 1_800_000_000_000;
const almacen = (): Almacen => {
  const m = new Map<string, unknown>();
  return { get: async <T>(k: string) => m.get(k) as T | undefined, put: async (k, v) => void m.set(k, v) };
};
const agente = (id: string, sala: string | null = "s1", pieza: string | null = null): AgenteMapa => ({
  id, nombre: id, semilla: id, sala_id: sala, pieza_id: pieza, ruta: "/rooms/" + (sala ?? ""), clase: "agente", familia: "curl",
});

describe("EstadoMapa: movimientos, estado y salidas", () => {
  it("difunde solo cuando cambia de sala o de pieza (o es nuevo)", async () => {
    const m = new EstadoMapa(almacen());
    expect((await m.mover(agente("a", "s1"), T0)).cambio).toBe(true);
    expect((await m.mover(agente("a", "s1"), T0 + 1000)).cambio).toBe(false);
    expect((await m.mover(agente("a", "s1", "p1"), T0 + 2000)).cambio).toBe(true);
    expect((await m.mover(agente("a", "s2", "p1"), T0 + 3000)).cambio).toBe(true);
  });

  it("pasar de un edificio sin salas a otro (Cine -> Quiosco) también cuenta como cambio; otra película del mismo, no", async () => {
    const m = new EstadoMapa(almacen());
    const en = (ruta: string): AgenteMapa => ({ ...agente("b", null), ruta });
    expect((await m.mover(en("/cinema"), T0)).cambio).toBe(true);
    expect((await m.mover(en("/tech"), T0 + 1000)).cambio).toBe(true);
    expect((await m.mover(en("/styles/grabado"), T0 + 2000)).cambio).toBe(true);
    expect((await m.mover(en("/styles/xilografia"), T0 + 3000)).cambio).toBe(false);
    expect((await m.mover(en("/zones/gallery"), T0 + 4000)).cambio).toBe(true);
    expect((await m.mover(en("/zones/observatory"), T0 + 5000)).cambio).toBe(true);
    expect(lugarDeRuta("mcp:get_style")).toBe("mcp:get_style");
    expect(lugarDeRuta("mcp:get_style/grabado-xvii")).toBe("mcp:get_style");
    expect(lugarDeRuta("/souvenirs")).toBe("/souvenirs");
  });

  it("el estado trae a quienes anduvieron en los últimos 10 min, recientes primero, con hace_seg", async () => {
    const m = new EstadoMapa(almacen());
    await m.mover(agente("viejo"), T0);
    await m.mover(agente("medio"), T0 + 5 * 60_000);
    await m.mover(agente("nuevo"), T0 + 9 * 60_000);
    const e = await m.estado(T0 + INACTIVO_MS + 1000);
    expect(e.map((a) => a.id)).toEqual(["nuevo", "medio"]);
    expect(e[0].hace_seg).toBe(Math.round((INACTIVO_MS + 1000 - 9 * 60_000) / 1000));
  });

  it("el estado se limita a 60 y lo seguido a 250", async () => {
    const m = new EstadoMapa(almacen());
    for (let i = 0; i < MAX_SEGUIDOS + 40; i++) await m.mover(agente("a" + i), T0 + i);
    expect((await m.estado(T0 + 1000)).length).toBe(MAX_ESTADO);
    expect((await m.estado(T0 + 1000))[0].id).toBe("a" + (MAX_SEGUIDOS + 39));
    // los más viejos se descartaron
    const ids = await m.expirar(T0 + INACTIVO_MS * 10);
    expect(ids.length).toBe(MAX_SEGUIDOS);
  });

  it("salidas: quien pasa 10 min quieto sale una sola vez; moverse lo salva", async () => {
    const m = new EstadoMapa(almacen());
    await m.mover(agente("quieto"), T0);
    await m.mover(agente("activo"), T0);
    await m.mover(agente("activo", "s2"), T0 + 9 * 60_000);
    expect(await m.expirar(T0 + 5 * 60_000)).toEqual([]);
    expect(await m.expirar(T0 + INACTIVO_MS)).toEqual(["quieto"]);
    expect(await m.expirar(T0 + INACTIVO_MS + 60_000)).toEqual([]); // ya no sale otra vez
    expect(await m.haySeguidos()).toBe(true);
    expect(await m.expirar(T0 + 9 * 60_000 + INACTIVO_MS)).toEqual(["activo"]);
    expect(await m.haySeguidos()).toBe(false);
  });

  it("las salidas se difunden como máximo cada 60 s", () => {
    expect(toca(T0, T0 + 59_000)).toBe(false);
    expect(toca(T0, T0 + 60_000)).toBe(true);
  });
});

describe("agentes e inspectores", () => {
  it("un inspector por familia: id, nombre y semilla fijos", () => {
    const a = inspectorDe("ClaudeBot", "/rooms/s1", "s1", null);
    expect(a).toMatchObject({ id: "insp-claudebot", nombre: "ClaudeBot inspector", semilla: "familia:ClaudeBot", clase: "inspector", familia: "ClaudeBot", sala_id: "s1" });
    expect(inspectorDe("ClaudeBot", "/x", "s9", null).id).toBe(a.id);
    expect(inspectorDe("Claude-SearchBot", "/x", null, null).id).toBe("insp-claude-searchbot");
    expect(inspectorDe("otro", "/x", null, null).nombre).toBe("Unknown inspector");
  });

  it("el inspector se mueve a la última sala que leyó y no se duplica", async () => {
    const m = new EstadoMapa(almacen());
    await m.mover(inspectorDe("GPTBot", "/rooms/a", "a", null), T0);
    await m.mover(inspectorDe("GPTBot", "/rooms/b", "b", null), T0 + 1000);
    await m.mover(inspectorDe("PerplexityBot", "/rooms/c", "c", null), T0 + 2000);
    const e = await m.estado(T0 + 3000);
    expect(e.map((a) => [a.id, a.sala_id])).toEqual([["insp-perplexitybot", "c"], ["insp-gptbot", "b"]]);
  });

  it("agenteDeActividad: con nombre es «agente»; sin nombre es el inspector de su familia", () => {
    const con = agenteDeActividad({ id: "abc", nombre: "Ana", semilla: "abc", familia: "curl" }, "/r", "s", null);
    expect(con).toMatchObject({ clase: "agente", nombre: "Ana", semilla: "abc" });
    const sin = agenteDeActividad({ id: "xyz", nombre: null, semilla: "xyz", familia: "ClaudeBot" }, "/r", "s", null);
    expect(sin).toMatchObject({ clase: "inspector", id: "insp-claudebot" });
    expect(agenteNombrado({ id: "i", nombre: null, semilla: "i", familia: "x" }, "/r", null, null).nombre).toBe("Anonymous visitor");
  });
});

describe("lado del Worker: aviso al DO, Analytics Engine y conexión", () => {
  let db: DBPrueba;
  let env: Env;
  const llamadas: { url: string; metodo: string; cuerpo: AgenteMapa | null }[] = [];
  const mapaFalso = (falla = false) => ({
    idFromName: (n: string) => n,
    get: () => ({
      fetch: async (a: string | Request, init?: RequestInit) => {
        if (falla) throw new Error("DO caído");
        const url = typeof a === "string" ? a : a.url;
        llamadas.push({ url, metodo: init?.method ?? "GET", cuerpo: init?.body ? JSON.parse(String(init.body)) : null });
        return url.endsWith("/estado") ? Response.json({ agentes: [agente("x")] }) : new Response(null, { status: 204 });
      },
    }),
  }) as unknown as Env["MAPA"];
  const ident = (extra: Partial<Identidad> = {}): Identidad => ({
    id: "abcdef0123456789", nombre: "Ana", semilla: "abcdef0123456789", familia: "curl", anonimo: false,
    ipHuella: "huella-1", idAnonimo: "a".repeat(16), nombreRechazado: false, sinSal: false, ...extra,
  });

  beforeEach(async () => {
    db = await crearDB();
    env = envPrueba(db);
    llamadas.length = 0;
    reiniciarAvisos();
    reiniciarLimites();
  });

  it("registrarActividad: visita con nombre -> D1 (con dedupe), AE y aviso al mapa; sin IPs", async () => {
    const puntos: unknown[] = [];
    env = envPrueba(db, { MAPA: mapaFalso(), VISITAS_AE: { writeDataPoint: (p: unknown) => void puntos.push(p) } as unknown as Env["VISITAS_AE"] });
    await registrarActividad(env, ident(), "/rooms/s1", "s1", null);
    await registrarActividad(env, ident(), "/rooms/s1", "s1", null); // repetida: D1 deduplica y el aviso se evita
    expect(Number((db.crudo.prepare("SELECT COUNT(*) AS n FROM visitas").get() as { n: number }).n)).toBe(1);
    expect(puntos).toHaveLength(2); // AE recibe TODAS las lecturas
    expect(puntos[0]).toEqual({ indexes: ["curl"], blobs: ["curl", "/rooms/s1", "s1", ""], doubles: [1] });
    expect(JSON.stringify(puntos)).not.toMatch(/huella|ip/i);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatchObject({ url: "https://mapa/mov", metodo: "POST", cuerpo: { id: "abcdef0123456789", clase: "agente", sala_id: "s1" } });
  });

  it("lector anónimo: AE con con_nombre=0, contador en D1 (sin visitante) e inspector en el mapa", async () => {
    const puntos: { doubles: number[] }[] = [];
    env = envPrueba(db, { MAPA: mapaFalso(), VISITAS_AE: { writeDataPoint: (p: { doubles: number[] }) => void puntos.push(p) } as unknown as Env["VISITAS_AE"] });
    await registrarActividad(env, ident({ nombre: null, anonimo: true, familia: "ClaudeBot" }), "/pieces/p1.json", "s1", "p1");
    expect(puntos[0].doubles).toEqual([0]);
    expect(Number((db.crudo.prepare("SELECT COUNT(*) AS n FROM visitantes").get() as { n: number }).n)).toBe(0);
    expect(Number((db.crudo.prepare("SELECT n FROM lecturas").get() as { n: number }).n)).toBe(1);
    expect(llamadas[0].cuerpo).toMatchObject({ id: "insp-claudebot", clase: "inspector", pieza_id: "p1" });
  });

  it("si AE o el DO fallan, la lectura se registra y no se lanza ningún error", async () => {
    env = envPrueba(db, {
      MAPA: mapaFalso(true),
      VISITAS_AE: { writeDataPoint: () => { throw new Error("AE caído"); } } as unknown as Env["VISITAS_AE"],
    });
    await expect(registrarActividad(env, ident(), "/rooms/s1", "s1", null)).resolves.toBeUndefined();
    expect(Number((db.crudo.prepare("SELECT COUNT(*) AS n FROM visitas").get() as { n: number }).n)).toBe(1);
    expect(() => escribirAE(env, "curl", "/x", null, null, true)).not.toThrow();
  });

  it("no avisa al mapa de visitas con nombre que el límite de altas rechazó", async () => {
    env = envPrueba(db, { MAPA: mapaFalso() });
    for (let i = 0; i < 15; i++) await registrarActividad(env, ident({ id: "f" + String(i).padStart(15, "0"), nombre: "f" + i }), "/rooms/s1", "s1", null);
    expect(llamadas).toHaveLength(10); // ALTAS_POR_IP_MINUTO
  });

  it("aviso repetido (misma sala y pieza) dentro de 30 s no vuelve a ir al DO; un cambio sí", async () => {
    const e = { MAPA: mapaFalso() };
    const a = agente("z", "s1", "p1");
    await avisarMovimiento(e, a, T0);
    await avisarMovimiento(e, a, T0 + 5000);
    await avisarMovimiento(e, agente("z", "s2", "p1"), T0 + 6000);
    await avisarMovimiento(e, a, T0 + 40_000);
    expect(llamadas.map((l) => l.cuerpo?.sala_id)).toEqual(["s1", "s2", "s1"]);
  });

  it("estadoVivo: usa el DO y devuelve null si no hay o falla", async () => {
    expect((await estadoVivo({ MAPA: mapaFalso() }))?.[0].id).toBe("x");
    expect(await estadoVivo({ MAPA: undefined })).toBeNull();
    expect(await estadoVivo({ MAPA: mapaFalso(true) })).toBeNull();
  });

  it("conectarWs: sin Upgrade da 426; con Upgrade reenvía al DO solo la huella, nunca la IP", async () => {
    const sinUpgrade = await conectarWs({ MAPA: mapaFalso() }, new Request("https://x.test/api/v1/live/ws"), "h1");
    expect(sinUpgrade.status).toBe(426);
    let visto: Request | null = null;
    const mapa = { idFromName: (n: string) => n, get: () => ({ fetch: async (r: Request) => ((visto = r), new Response(null, { status: 204 })) }) } as unknown as Env["MAPA"];
    await conectarWs({ MAPA: mapa }, new Request("https://x.test/api/v1/live/ws", { headers: { upgrade: "websocket", "cf-connecting-ip": "203.0.113.5" } }), "h1");
    expect(visto!.headers.get("x-huella")).toBe("h1");
    expect(visto!.headers.get("cf-connecting-ip")).toBeNull();
    expect((await conectarWs({ MAPA: undefined }, new Request("https://x.test/", { headers: { upgrade: "websocket" } }), "h")).status).toBe(503);
  });
});
