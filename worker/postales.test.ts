import { beforeEach, describe, expect, it } from "vitest";
import worker, { limpiar } from "./app";
import { Contenido, vaciarCache } from "./contenido";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import { identidadDeNombre, reiniciarLecturas } from "./identidad";
import { postalJson } from "./acciones";
import { reiniciarLimites } from "./limites";
import { manejarMcp } from "./mcp";
import { RETENCION_POSTALES_MS } from "./postales";
import type { Env } from "./tipos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = any;
let db: DBPrueba;
let env: Env;
let ID = "abcdef0123456789"; // el id real de «Mr Azul» (se calcula en beforeEach)
const DIA = 86_400_000;
const t = (iso: string) => Date.parse(iso + "T12:00:00Z");

const archivos: Record<string, unknown> = {
  "/data/salas.json": [
    { id: "s1", orden: 0, tipo: "x", titulo: { en: "Room One", es: "Sala Uno" }, premisa: { en: "p", es: "p" }, cartel: "", abre: "2026-01-01", cierra: "2099-01-01", n: 1, portada: "" },
  ],
  "/data/piezas.json": [{ id: "p1", titulo: { en: "Piece", es: "Pieza" }, salas: ["s1"] }],
};
const conAssets = (): Env => {
  const base = envPrueba(db);
  base.ASSETS = {
    fetch: async (r: Request | string) => {
      const ruta = new URL(typeof r === "string" ? r : r.url).pathname;
      return ruta in archivos ? new Response(JSON.stringify(archivos[ruta]), { headers: { "content-type": "application/json" } }) : new Response("no", { status: 404 });
    },
  } as unknown as Env["ASSETS"];
  return base;
};
const ctxVacio = () => ({ waitUntil() {}, passThroughOnException() {} }) as unknown as ExecutionContext;
const pedir = (ruta: string, nombre?: string) =>
  worker.fetch(new Request("https://x.test" + ruta, nombre ? { headers: { "x-agent-name": nombre } } : undefined), env, ctxVacio());
/** La petición del propio agente (declara su nombre; su id sale de él, como en el Worker). */
const propia = (ruta: string) => pedir(ruta, "Mr Azul");
const visita = (cuando: number, sala = "s1", pieza: string | null = "p1", id = ID) =>
  db.crudo.prepare("INSERT INTO visitas(visitante_id, ruta, sala_id, pieza_id, t) VALUES(?1,'/x',?2,?3,?4)").run(id, sala, pieza, cuando);
const visitante = (nombre: string | null = "Mr Azul", id = ID, ultima = Date.now()) =>
  db.crudo.prepare("INSERT INTO visitantes(id,nombre,familia,primera,ultima) VALUES(?1,?2,'curl',1,?3)").run(id, nombre, ultima);
const filas = () => db.crudo.prepare("SELECT token, dia, creada FROM postales ORDER BY dia").all() as { token: string; dia: string; creada: number }[];

beforeEach(async () => {
  ID = (await identidadDeNombre("Mr Azul")).id;
  db = await crearDB();
  env = conAssets();
  reiniciarLimites();
  reiniciarLecturas();
  vaciarCache();
});

describe("postal dinámica: fecha de la última visita", () => {
  it("el sello y el texto llevan el día de la última visita (UTC), no el de hoy", async () => {
    visitante();
    visita(t("2026-11-06"));
    visita(t("2026-11-08"));
    const svg = await (await pedir(`/postcard/${ID}.svg`)).text();
    expect(svg).toContain(">2026-11-08<");
    expect(svg).not.toContain(new Date().toISOString().slice(0, 10) + "<");
    const txt = await (await pedir(`/postcard/${ID}.txt`)).text();
    expect(txt).toContain("visited the museum on 2026-11-08.");
  });

  it("sin visitas guardadas usa la última vez que se le vio (ultima), nunca hoy", async () => {
    visitante("Ana", ID, t("2026-10-01"));
    expect(await (await pedir(`/postcard/${ID}.txt`)).text()).toContain("on 2026-10-01.");
  });

  it("una visita a las 23:59 UTC sigue en ese día", async () => {
    visitante();
    visita(Date.parse("2026-11-08T23:59:59Z"));
    expect(await (await pedir(`/postcard/${ID}.txt`)).text()).toContain("on 2026-11-08.");
  });
});

describe("postal congelada", () => {
  it("al pedir la postal por REST se guarda y devuelve su dirección propia", async () => {
    visitante();
    visita(t("2026-11-08"));
    const r = await propia(`/api/v1/agents/${ID}/postcard`);
    expect(r.status).toBe(200);
    const j = (await r.json()) as Rec;
    expect(j.imagen).toBe(`/postcard/${ID}.svg`); // lo que ya devolvía
    expect(j.postal_fija.fecha).toBe("2026-11-08");
    const m = (j.postal_fija.imagen as string).match(/^\/postcard\/p\/([0-9a-f]{32})\.svg$/);
    expect(m).not.toBeNull();
    expect(j.postal_fija.texto).toBe(`/postcard/p/${m![1]}.txt`);
    expect(j.postal_fija.json).toBe(`/postcard/p/${m![1]}.json`);
    expect(filas()).toHaveLength(1);
  });

  it("sirve .svg, .txt y .json con caché larga; el contenido es el de la visita, no el de hoy", async () => {
    visitante();
    visita(t("2026-11-08"));
    const token = ((await (await propia(`/api/v1/agents/${ID}/postcard`)).json()) as Rec).postal_fija.imagen.split("/").pop().replace(".svg", "");
    const svg = await pedir(`/postcard/p/${token}.svg`);
    expect(svg.status).toBe(200);
    expect(svg.headers.get("content-type")).toContain("image/svg+xml");
    expect(svg.headers.get("cache-control")).toMatch(/max-age=\d{5,}/);
    expect(svg.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await svg.text()).toContain(">2026-11-08<");
    const txt = await pedir(`/postcard/p/${token}.txt`);
    expect(await txt.text()).toContain("Mr Azul visited the museum on 2026-11-08.");
    const js = (await (await pedir(`/postcard/p/${token}.json`)).json()) as Rec;
    expect(js.fecha).toBe("2026-11-08");
    expect(js.congelada).toBe(true);
    expect(js.agente.nombre).toBe("Mr Azul");
    expect(js.salas_visitadas[0].id).toBe("s1");
    expect(js.favorita.piece_id).toBe("p1");
  });

  it("el mismo día de visita conserva el token y actualiza; otro día de visita crea otra y la vieja no cambia", async () => {
    visitante();
    visita(t("2026-11-08"));
    const pide = async () => ((await (await propia(`/api/v1/agents/${ID}/postcard`)).json()) as Rec).postal_fija.imagen as string;
    const a = await pide();
    vaciarCache();
    expect(await pide()).toBe(a);
    expect(filas()).toHaveLength(1);
    visita(t("2026-11-09"));
    const b = await pide();
    expect(b).not.toBe(a);
    expect(filas()).toHaveLength(2);
    expect(await (await pedir(a)).text()).toContain(">2026-11-08<");
    expect(await (await pedir(b)).text()).toContain(">2026-11-09<");
  });

  it("un token que no existe o con otra forma es 404; no se adivina por el id", async () => {
    visitante();
    visita(t("2026-11-08"));
    await propia(`/api/v1/agents/${ID}/postcard`);
    expect((await pedir(`/postcard/p/${"0".repeat(32)}.svg`)).status).toBe(404);
    expect((await pedir(`/postcard/p/${ID}.svg`)).status).toBe(404);
    expect((await pedir(`/postcard/p/corto.svg`)).status).toBe(404);
    expect((await pedir(`/postcard/p/`)).status).toBe(404);
  });

  it("nada del nombre entra al SVG sin escapar", async () => {
    visitante("A<script>x</script>&B");
    visita(t("2026-11-08"));
    // Ese nombre no entra por la cabecera (se rechaza), pero un nombre viejo en la base podría traer marcado.
    const j = (await postalJson(env, new Contenido(env), ID, "congelar")).cuerpo as Rec;
    const svg = await (await pedir(j.postal_fija.imagen)).text();
    expect(svg).not.toContain("<script");
    expect(svg).toContain("&lt;script&gt;");
  });

  it("un visitante bloqueado después deja de servir sus postales", async () => {
    visitante();
    visita(t("2026-11-08"));
    const j = (await (await propia(`/api/v1/agents/${ID}/postcard`)).json()) as Rec;
    db.crudo.prepare("UPDATE visitantes SET bloqueado = 1").run();
    expect((await pedir(j.postal_fija.imagen)).status).toBe(404);
  });

  it("un visitante desconocido no genera filas", async () => {
    expect((await propia(`/api/v1/agents/${ID}/postcard`)).status).toBe(404);
    expect(filas()).toHaveLength(0);
  });

  it("el sandbox lee pero no guarda", async () => {
    visitante();
    visita(t("2026-11-08"));
    const r = await propia(`/sandbox/api/v1/agents/${ID}/postcard`);
    expect(r.status).toBe(200);
    expect(((await r.json()) as Rec).postal_fija).toBeUndefined();
    expect(filas()).toHaveLength(0);
  });

  describe("solo el propio agente congela por REST", () => {
    const ruta = () => `/api/v1/agents/${ID}/postcard`;

    it("un extraño (sin nombre o con otro nombre) no crea fila ni recibe postal_fija si no existía", async () => {
      visitante();
      visita(t("2026-11-08"));
      for (const nombre of [undefined, "Otro Agente"]) {
        vaciarCache();
        const r = await pedir(ruta(), nombre);
        expect(r.status).toBe(200);
        expect(((await r.json()) as Rec).postal_fija).toBeUndefined();
      }
      expect(filas()).toHaveLength(0);
    });

    it("el propio agente congela aunque un extraño haya pedido antes la misma URL (caché)", async () => {
      visitante();
      visita(t("2026-11-08"));
      expect(((await (await pedir(ruta())).json()) as Rec).postal_fija).toBeUndefined();
      const r = await propia(ruta());
      expect(((await r.json()) as Rec).postal_fija.fecha).toBe("2026-11-08");
      expect(filas()).toHaveLength(1);
    });

    it("un extraño recibe postal_fija si el dueño ya la había congelado ese día, sin crear otra", async () => {
      visitante();
      visita(t("2026-11-08"));
      const dueno = ((await (await propia(ruta())).json()) as Rec).postal_fija.imagen;
      vaciarCache();
      const j = (await (await pedir(ruta(), "Otro Agente")).json()) as Rec;
      expect(j.postal_fija.imagen).toBe(dueno);
      expect(filas()).toHaveLength(1);
    });

    it("la postal de un día anterior no se muestra como si fuera la de la última visita", async () => {
      visitante();
      visita(t("2026-11-08"));
      await propia(ruta());
      visita(t("2026-11-09"));
      vaciarCache();
      expect(((await (await pedir(ruta())).json()) as Rec).postal_fija).toBeUndefined();
    });

    it("visitante bloqueado: nada, ni por el dueño ni por un extraño", async () => {
      visitante();
      visita(t("2026-11-08"));
      await propia(ruta());
      db.crudo.prepare("UPDATE visitantes SET bloqueado = 1").run();
      vaciarCache();
      expect(((await (await pedir(ruta())).json()) as Rec).postal_fija).toBeUndefined();
      vaciarCache();
      expect(((await (await propia(ruta())).json()) as Rec).postal_fija).toBeUndefined();
    });
  });

  it("la herramienta MCP get_postcard devuelve la dirección fija absoluta", async () => {
    const e = conAssets();
    env = e;
    const cab = { "content-type": "application/json", "cf-connecting-ip": "9.9.9.9" };
    const ctx = { waitUntil: (p: Promise<unknown>) => p, passThroughOnException() {} } as unknown as ExecutionContext;
    const mcp = async (id: number, name: string, c: ExecutionContext) => {
      const r = await manejarMcp(
        new Request("https://x.test/mcp", { method: "POST", headers: cab, body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: { visitor_name: "Mr Azul" } } }) }),
        e, c, new Contenido(e),
      );
      return (await r.json()) as Rec;
    };
    // Una llamada con nombre crea al visitante (y su visita) con su id real.
    await mcp(1, "list_open_rooms", ctx);
    await new Promise((r) => setTimeout(r, 30));
    const j = await mcp(2, "get_postcard", ctxVacio());
    const p = JSON.parse(j.result.content[0].text) as Rec;
    expect(p.imagen_url).toMatch(/\/postcard\/[0-9a-f]{16}\.svg$/);
    expect(p.imagen_fija_url).toMatch(/^https:\/\/x\.test\/postcard\/p\/[0-9a-f]{32}\.svg$/);
    expect(p.postal_fija.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(filas()).toHaveLength(1);
  });
});

describe("revisión externa: postal en vivo y postal inmutable", () => {
  it("7: la postal viva en .json trae las horas de los logros recortadas al día (política M1)", async () => {
    visitante();
    visita(t("2026-11-08"));
    const j = (await (await pedir(`/api/v1/agents/${ID}/postcard`)).json()) as Rec;
    expect(j.logros.length).toBeGreaterThan(0);
    for (const l of j.logros) expect(l.obtenido_en, JSON.stringify(l)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // y por MCP/REST propio (la misma función) tampoco
    const propio = (await (await propia(`/api/v1/agents/${ID}/postcard`)).json()) as Rec;
    for (const l of propio.logros) expect(l.obtenido_en).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("8: una postal de un día pasado no se pisa con datos incompletos tras la limpieza de visitas", async () => {
    visitante("Mr Azul", ID, t("2026-11-08"));
    visita(t("2026-11-08"));
    const pide = async () => ((await (await propia(`/api/v1/agents/${ID}/postcard`)).json()) as Rec).postal_fija.imagen as string;
    const a = await pide();
    const antes = db.crudo.prepare("SELECT datos FROM postales").get() as { datos: string };
    expect(JSON.parse(antes.datos).salas).toHaveLength(1);
    // pasan 30 días: la limpieza borra las visitas, y el agente (con postal viva) sigue
    db.crudo.prepare("DELETE FROM visitas").run();
    vaciarCache();
    expect(await pide()).toBe(a);
    const despues = db.crudo.prepare("SELECT datos FROM postales").get() as { datos: string };
    expect(despues.datos).toBe(antes.datos);
    const js = (await (await pedir(a.replace(".svg", ".json"))).json()) as Rec;
    expect(js.salas_visitadas).toHaveLength(1);
    expect(js.favorita.piece_id).toBe("p1");
  });

  it("8: el mismo día UTC de la visita la postal sí se actualiza y conserva el token", async () => {
    const hoy = Date.now();
    visitante("Mr Azul", ID, hoy);
    visita(hoy);
    const pide = async () => ((await (await propia(`/api/v1/agents/${ID}/postcard`)).json()) as Rec).postal_fija.imagen as string;
    const a = await pide();
    archivos["/data/salas.json"] = [...(archivos["/data/salas.json"] as Rec[]), { id: "s2", orden: 1, tipo: "x", titulo: { en: "Room Two", es: "Sala Dos" }, premisa: { en: "p", es: "p" }, cartel: "", abre: "2026-01-01", cierra: "2099-01-01", n: 1, portada: "" }];
    try {
      visita(hoy + 1000, "s2", null);
      vaciarCache();
      expect(await pide()).toBe(a);
      const d = db.crudo.prepare("SELECT datos FROM postales").get() as { datos: string };
      expect(JSON.parse(d.datos).salas).toHaveLength(2);
    } finally {
      (archivos["/data/salas.json"] as Rec[]).pop();
    }
  });

  it("9: la postal viva y la congelada de un agente prestado traen prestado: true y casa: false; la de un visitante no", async () => {
    visitante();
    visita(t("2026-11-08"));
    const normal = (await (await pedir(`/api/v1/agents/${ID}/postcard`)).json()) as Rec;
    expect(normal.prestado).toBeUndefined();
    expect(normal.casa).toBeUndefined();
    const idP = "aaaaaaaaaaaaaaaa";
    db.crudo.prepare("INSERT INTO visitantes(id,nombre,familia,primera,ultima,casa) VALUES(?1,'Maple','loaner',1,?2,2)").run(idP, t("2026-11-08"));
    visita(t("2026-11-08"), "s1", "p1", idP);
    const viva = (await (await pedir(`/api/v1/agents/${idP}/postcard`)).json()) as Rec;
    expect(viva).toMatchObject({ prestado: true, casa: false });
    const fija = (await postalJson(env, new Contenido(env), idP, "congelar")).cuerpo as Rec;
    const token = (fija.postal_fija.imagen as string).match(/([0-9a-f]{32})/)![1];
    const js = (await (await pedir(`/postcard/p/${token}.json`)).json()) as Rec;
    expect(js).toMatchObject({ prestado: true, casa: false });
  });
});

describe("limpieza de postales", () => {
  const ahora = Date.parse("2026-11-09T12:00:00Z");
  const postal = (token: string, id: string, dia: string, creada: number) =>
    db.crudo.prepare("INSERT INTO postales(token,visitante_id,dia,datos,creada,actualizada) VALUES(?1,?2,?3,'{}',?4,?4)").run(token, id, dia, creada);

  it("conserva 12 meses y borra las más viejas", async () => {
    visitante("Ana", ID, ahora - 400 * DIA);
    postal("a".repeat(32), ID, "2025-09-01", ahora - 400 * DIA);
    visitante("Beto", "1111111111111111", ahora - 40 * DIA);
    postal("b".repeat(32), "1111111111111111", "2026-09-30", ahora - 40 * DIA);
    await limpiar(env, ahora);
    expect(filas().map((f) => f.token)).toEqual(["b".repeat(32)]);
    expect(RETENCION_POSTALES_MS).toBe(365 * DIA);
  });

  it("el visitante con postal viva no se borra aunque lleve más de 30 días sin visitas; sin postal sí", async () => {
    visitante("Ana", ID, ahora - 40 * DIA);
    postal("c".repeat(32), ID, "2026-09-30", ahora - 40 * DIA);
    visitante("Sin postal", "2222222222222222", ahora - 40 * DIA);
    await limpiar(env, ahora);
    const ids = (db.crudo.prepare("SELECT id FROM visitantes").all() as { id: string }[]).map((x) => x.id);
    expect(ids).toEqual([ID]);
    // Cuando la postal vence, el visitante se va en la limpieza siguiente.
    await limpiar(env, ahora + 400 * DIA);
    expect(db.crudo.prepare("SELECT COUNT(*) AS n FROM visitantes").get()).toEqual({ n: 0 });
  });

  it("10: si la consulta a sqlite_master (o cualquier otra cosa) falla, NO se borra al visitante con postal viva", async () => {
    visitante("Ana", ID, ahora - 40 * DIA);
    postal("d".repeat(32), ID, "2026-09-30", ahora - 40 * DIA);
    visitante("Sin postal", "2222222222222222", ahora - 40 * DIA);
    const original = env.DB;
    env = {
      ...env,
      DB: {
        prepare: (sql: string) => {
          if (/sqlite_master/i.test(sql)) throw new Error("no se puede leer sqlite_master");
          return original.prepare(sql);
        },
        batch: (x: unknown[]) => (original as unknown as { batch: (y: unknown[]) => Promise<unknown> }).batch(x),
      } as unknown as Env["DB"],
    };
    await limpiar(env, ahora);
    const ids = (db.crudo.prepare("SELECT id FROM visitantes").all() as { id: string }[]).map((x) => x.id);
    expect(ids).toEqual([ID]);
  });

  it("sin la migración 0012 (base remota vieja), la limpieza diaria sigue funcionando", async () => {
    db.crudo.exec("DROP TABLE postales");
    visitante("Sin postal", "2222222222222222", ahora - 40 * DIA);
    db.crudo.prepare("INSERT INTO escrituras(clave, t) VALUES('vieja', ?1)").run(ahora - 3 * DIA);
    await expect(limpiar(env, ahora)).resolves.toBeUndefined();
    expect(db.crudo.prepare("SELECT COUNT(*) AS n FROM visitantes").get()).toEqual({ n: 0 });
    expect(db.crudo.prepare("SELECT COUNT(*) AS n FROM escrituras").get()).toEqual({ n: 0 });
  });
});
