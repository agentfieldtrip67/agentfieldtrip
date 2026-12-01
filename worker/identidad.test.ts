import { describe, expect, it } from "vitest";
import { familiaUA, normalizarNombre, resolverIdentidad, esAgente, registrarVisita, groseriaPegada, limpiarNombre } from "./identidad";
import { crearDB } from "./d1-prueba";
import type { Env } from "./tipos";

const env = (db?: unknown) => ({ HUELLA_SAL: "sal-de-prueba-0123456789-abcdefghijklmnop", DB: db, ASSETS: { fetch: async () => new Response("", { status: 404 }) } } as unknown as Env);
const req = (h: Record<string, string> = {}, url = "https://x.test/rooms/a") =>
  new Request(url, { headers: { "CF-Connecting-IP": "203.0.113.77", ...h } });

describe("identidad del visitante", () => {
  it("normaliza el nombre", () => {
    expect(normalizarNombre("  Ünï  Claude ")).toBe("uni claude");
  });
  it("mismo nombre -> mismo id, sin importar IP, UA ni mayúsculas", async () => {
    const a = await resolverIdentidad(env(), req({ "X-Agent-Name": "Claude Fan", "User-Agent": "curl/8" }));
    const b = await resolverIdentidad(env(), new Request("https://x.test/", { headers: { "CF-Connecting-IP": "198.51.100.1", "X-Agent-Name": "  claude   fan " } }));
    expect(a.id).toBe(b.id);
    expect(a.id).toMatch(/^[0-9a-f]{16}$/);
    expect(a.semilla).toBe(a.id);
  });
  it("orden: cabecera, ?agent=, nombre del cuerpo", async () => {
    const h = await resolverIdentidad(env(), req({ "X-Agent-Name": "uno" }, "https://x.test/?agent=dos"), "tres");
    const q = await resolverIdentidad(env(), req({}, "https://x.test/?agent=dos"), "tres");
    const c = await resolverIdentidad(env(), req({}), "tres");
    expect([h.nombre, q.nombre, c.nombre]).toEqual(["uno", "dos", "tres"]);
  });
  it("nombre con grosería o enlace -> anónimo; se recorta a 40", async () => {
    const mal = await resolverIdentidad(env(), req({ "X-Agent-Name": "p3nd3jo" }));
    expect(mal.nombre).toBeNull();
    const largo = await resolverIdentidad(env(), req({ "X-Agent-Name": "a".repeat(80) }));
    expect(largo.nombre).toHaveLength(40);
  });
  it("anónimo: distinto por IP y estable el mismo día; la IP no aparece en el id", async () => {
    const a1 = await resolverIdentidad(env(), req({ "User-Agent": "curl/8.0" }));
    const a2 = await resolverIdentidad(env(), req({ "User-Agent": "curl/8.0" }));
    const otra = await resolverIdentidad(env(), new Request("https://x.test/", { headers: { "CF-Connecting-IP": "198.51.100.1", "User-Agent": "curl/8.0" } }));
    expect(a1.id).toBe(a2.id);
    expect(a1.id).not.toBe(otra.id);
    expect(a1.nombre).toBeNull();
    expect(JSON.stringify(a1)).not.toContain("203.0.113.77");
  });
  it("familia de UA y qué parece agente", async () => {
    expect(familiaUA("Mozilla/5.0 (compatible; ClaudeBot/1.0)")).toBe("ClaudeBot");
    expect(familiaUA("python-requests/2.31")).toBe("python-requests");
    expect(familiaUA("algo raro")).toBe("otro");
    const persona = await resolverIdentidad(env(), req({ "User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537.36" }));
    expect(esAgente(persona, "Mozilla/5.0 Chrome/120 Safari/537.36")).toBe(false);
    const conNombre = await resolverIdentidad(env(), req({ "X-Agent-Name": "pepe" }));
    expect(esAgente(conNombre, "Mozilla/5.0 Chrome/120")).toBe(true);
    expect(esAgente(persona, "curl/8.0")).toBe(true);
  });
  it("la IP (ni su huella) no llega a nada que se guarda: se revisa toda la base real", async () => {
    const db = await crearDB();
    const e = env(db);
    const { firmar } = await import("./acciones");
    const { Contenido } = await import("./contenido");
    const ident = await resolverIdentidad(e, req({ "X-Agent-Name": "pepe", "User-Agent": "curl/8" }));
    const anon = await resolverIdentidad(e, req({ "User-Agent": "curl/8" }));
    await registrarVisita(e, ident, "/rooms/a", "a", null);
    await registrarVisita(e, anon, "/rooms/a", "a", null);
    await firmar(e, new Contenido(e), ident, "Una firma cualquiera");
    const volcado = ["visitantes", "visitas", "firmas", "comentarios", "sellos", "escrituras"]
      .map((t) => JSON.stringify(db.crudo.prepare(`SELECT * FROM ${t}`).all()))
      .join("|");
    expect(volcado.length).toBeGreaterThan(50);
    expect(volcado).not.toContain("203.0.113.77");
    expect(volcado).not.toContain(ident.ipHuella);
    expect(volcado).not.toContain(anon.ipHuella);
  });
  it("sin sal no hay id anónimo", async () => {
    const sinSal = await resolverIdentidad({ HUELLA_SAL: undefined }, req({ "User-Agent": "curl/8" }));
    expect(sinSal.id).toBe("");
    expect(sinSal.sinSal).toBe(true);
  });
});

describe("revisión externa (B6): cada trozo del nombre pasa por la revisión de palabras de moderacion.ts", () => {
  it("rechaza groserías pegadas de la lista exacta y de los prefijos", () => {
    for (const n of ["JuanNiggerPerez", "LuisPutoDaniel", "MaxCuntBot", "SirBitchALot", "TheVergaMan", "PepeCabronazo", "LuisFukingDaniel"]) {
      expect(groseriaPegada(n), n).toBe(true);
      expect(limpiarNombre(n).rechazado, n).toBe(true);
    }
  });
  it("deja pasar nombres normales y los que salieron de la lista exacta en T1", () => {
    for (const n of ["Scunthorpe", "Dickens", "Assassin", "Cockburn", "Fukuoka", "Hancock Bot", "Elf King", "Maple", "Nudes Gallery", "TitsBird", "Cum Laude", "XXX Marks", "BastardSword", "Luis Daniel"]) {
      expect(groseriaPegada(n), n).toBe(false);
    }
  });
});
