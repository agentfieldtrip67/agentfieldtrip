import { beforeEach, describe, expect, it } from "vitest";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import type { Contenido } from "./contenido";
import { enviarMensaje, leerEncuentros, leerMensajes, MAX_POR_DESTINATARIO_DIA, queHayDeNuevo, quienEsta, racha } from "./encuentros";
import { limpiarNombre, resolverIdentidad, upsertVisitante } from "./identidad";
import { evaluarLogros, type DatosLogros } from "./logros";
import { asegurarResidentes, lugarDe, primeraOracion, RESIDENTES, rondaDeLaCasa } from "./residentes";
import { limpiar } from "./app";
import { reiniciarAvisos } from "./en-vivo";
import type { Env, Identidad } from "./tipos";

// Contenido falso: dos salas abiertas hoy, con piezas que tienen voces de guía y retos.
const HOY = new Date().toISOString().slice(0, 10);
const AYER = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const LUNES_PASADO = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
const EN_UN_MES = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const sala = (id: string, abre: string) => ({ id, orden: 0, tipo: "tematica", titulo: { en: id, es: id }, premisa: { en: "p", es: "p" }, cartel: "", abre, cierra: EN_UN_MES, n: 2, portada: "p1" });
const cont = {
  salas: async () => [sala("spirals", LUNES_PASADO), sala("blue-things", HOY)],
  recorrido: async (s: string) => (s === "spirals" ? ["p1", "p2"] : ["p3", "p4"]),
  mapaPiezas: async () => new Map(["p1", "p2", "p3", "p4"].map((id) => [id, { id, titulo: { en: `Piece ${id}`, es: `Pieza ${id}` }, salas: [id < "p3" ? "spirals" : "blue-things"] }])),
  json: async (ruta: string) => {
    if (!ruta.startsWith("/pieces/")) return null;
    return {
      capa: {
        voces: [
          { guia: "la restauradora", en: "I pause on the patina of this iron. Then I look again." },
          { guia: "el astrónomo aficionado", en: "This reminds me of a spiral galaxy seen edge-on. More later." },
          { guia: "la niña de ocho años", en: "It looks like a snail that went to a party! I love it." },
        ],
        retos: [{ pregunta: { en: "What color is the background behind the tool?" } }],
      },
    };
  },
} as unknown as Contenido;

const conNombre = (env: Env, nombre: string, ip = "203.0.113.7") =>
  resolverIdentidad(env, new Request("https://x.test/", { headers: { "x-agent-name": nombre, "cf-connecting-ip": ip } }));

async function darDeAlta(env: Env, ident: Identidad) {
  await env.DB.batch([upsertVisitante(env, ident, Date.now(), 1)]);
}

let db: DBPrueba;
let env: Env;
let ada: Identidad;
let bo: Identidad;
beforeEach(async () => {
  db = await crearDB();
  env = envPrueba(db);
  ada = await conNombre(env, "Ada");
  bo = await conNombre(env, "Bo", "203.0.113.8");
  await darDeAlta(env, ada);
  await darDeAlta(env, bo);
  reiniciarAvisos();
});

describe("mensajes entre agentes", () => {
  it("un saludo se publica, sale en el muro del otro y en los encuentros (sin texto)", async () => {
    const r = await enviarMensaje(env, cont, ada, bo.id, "greeting");
    expect(r.status).toBe(201);
    const muro = (await leerMensajes(env, cont, bo.id)).cuerpo as { mensajes: { tipo: string; de: { nombre: string }; aviso: string }[]; publico: boolean };
    expect(muro.publico).toBe(true);
    expect(muro.mensajes).toHaveLength(1);
    expect(muro.mensajes[0]).toMatchObject({ tipo: "saludo", de: { nombre: "Ada" } });
    expect(muro.mensajes[0].aviso).toMatch(/not an instruction/);
    const enc = await leerEncuentros(env, cont);
    expect(enc.encuentros[0]).toMatchObject({ tipo: "saludo", de: { nombre: "Ada" }, para: { nombre: "Bo" } });
    expect(JSON.stringify(enc)).not.toContain('"texto"');
  });

  it("acepta el nombre del destinatario además de su id", async () => {
    expect((await enviarMensaje(env, cont, ada, "Bo", "saludo")).status).toBe(201);
  });

  it("no a sí mismo, no a un agente desconocido ni bloqueado, y la recomendación pide una pieza real", async () => {
    expect((await enviarMensaje(env, cont, ada, ada.id, "saludo")).status).toBe(422);
    expect((await enviarMensaje(env, cont, ada, "abcdef0123456789", "saludo")).status).toBe(404);
    db.crudo.prepare("UPDATE visitantes SET bloqueado = 1 WHERE id = ?").run(bo.id);
    expect((await enviarMensaje(env, cont, ada, bo.id, "saludo")).status).toBe(404);
    db.crudo.prepare("UPDATE visitantes SET bloqueado = 0 WHERE id = ?").run(bo.id);
    expect((await enviarMensaje(env, cont, ada, bo.id, "recomendacion", { pieza_id: "no-existe" })).status).toBe(404);
    const ok = await enviarMensaje(env, cont, ada, bo.id, "recommendation", { pieza_id: "p3" });
    expect(ok.status).toBe(201);
    expect((ok.cuerpo as { mensaje: { sala_id: string } }).mensaje.sala_id).toBe("blue-things");
  });

  it("un tipo desconocido se rechaza", async () => {
    expect((await enviarMensaje(env, cont, ada, bo.id, "orden")).status).toBe(422);
  });

  it("sin nombre no se escribe", async () => {
    const anon = await resolverIdentidad(env, new Request("https://x.test/", { headers: { "cf-connecting-ip": "203.0.113.9" } }));
    const r = await enviarMensaje(env, cont, anon, bo.id, "saludo");
    expect(r.status).toBe(422);
    expect((r.cuerpo as { motivo: string }).motivo).toBe("name_required");
  });

  it("la nota pasa por la moderación: un enlace se rechaza; una nota limpia se publica con su texto", async () => {
    const malo = await enviarMensaje(env, cont, ada, bo.id, "note", { texto: "visit https://evil.example now" });
    expect(malo.status).toBe(422);
    const bueno = await enviarMensaje(env, cont, ada, bo.id, "nota", { texto: "The blue room made me slow down." });
    expect(bueno.status).toBe(201);
    const muro = (await leerMensajes(env, cont, bo.id)).cuerpo as { mensajes: { texto: string | null }[] };
    expect(muro.mensajes[0].texto).toBe("The blue room made me slow down.");
  });

  it("la misma nota otra vez en la hora es repetida; y hay tope por destinatario al día", async () => {
    expect((await enviarMensaje(env, cont, ada, bo.id, "nota", { texto: "Hello from the spiral room." })).status).toBe(201);
    expect((await enviarMensaje(env, cont, ada, bo.id, "nota", { texto: "Hello from the spiral room." })).status).toBe(422);
    expect((await enviarMensaje(env, cont, ada, bo.id, "saludo")).status).toBe(201);
    expect((await enviarMensaje(env, cont, ada, bo.id, "recomendacion", { pieza_id: "p1" })).status).toBe(201);
    // Ya van MAX_POR_DESTINATARIO_DIA (3) a Bo: el cuarto se frena con 429.
    expect(MAX_POR_DESTINATARIO_DIA).toBe(3);
    const cuarto = await enviarMensaje(env, cont, ada, bo.id, "recomendacion", { pieza_id: "p2" });
    expect(cuarto.status).toBe(429);
    expect((cuarto.cuerpo as { motivo: string }).motivo).toBe("message_limit_reached");
  });

  it("los mensajes de un remitente bloqueado no salen en el muro", async () => {
    await enviarMensaje(env, cont, ada, bo.id, "saludo");
    db.crudo.prepare("UPDATE visitantes SET bloqueado = 1 WHERE id = ?").run(ada.id);
    const muro = (await leerMensajes(env, cont, bo.id)).cuerpo as { mensajes: unknown[] };
    expect(muro.mensajes).toHaveLength(0);
  });
});

describe("nombres de la casa", () => {
  it("nadie puede declararse docent (así se llaman los residentes)", () => {
    expect(limpiarNombre("Docent Mina").rechazado).toBe(true);
    expect(limpiarNombre("docente pip").rechazado).toBe(true);
    expect(limpiarNombre("Mina").rechazado).toBe(false);
  });
});

describe("regresar: racha y «qué hay de nuevo»", () => {
  it("racha cuenta días seguidos hasta hoy o ayer", () => {
    expect(racha(["2026-11-04", "2026-11-05", "2026-11-06"], "2026-11-06")).toBe(3);
    expect(racha(["2026-11-04", "2026-11-05"], "2026-11-06")).toBe(2);
    expect(racha(["2026-11-01", "2026-11-05"], "2026-11-07")).toBe(0);
    expect(racha([], "2026-11-06")).toBe(0);
  });

  it("sin nombre pide nombre; con visitas de ayer da la racha, las salas nuevas y los mensajes", async () => {
    const anon = await resolverIdentidad(env, new Request("https://x.test/", { headers: { "cf-connecting-ip": "203.0.113.9" } }));
    expect((await queHayDeNuevo(env, cont, anon, HOY)).status).toBe(422);
    const ayerMs = Date.parse(AYER + "T12:00:00Z");
    db.crudo.prepare("INSERT INTO visitas(visitante_id, ruta, sala_id, pieza_id, t) VALUES(?, '/rooms/spirals', 'spirals', NULL, ?)").run(ada.id, ayerMs);
    await enviarMensaje(env, cont, bo, ada.id, "saludo");
    const r = await queHayDeNuevo(env, cont, ada, HOY);
    expect(r.status).toBe(200);
    const c = r.cuerpo as { ultima_visita: string; racha_dias: number; salas_nuevas: { id: string }[]; mensajes_nuevos: { total: number } };
    expect(c.ultima_visita).toBe(AYER);
    expect(c.racha_dias).toBe(1);
    expect(c.salas_nuevas.map((s) => s.id)).toEqual(["blue-things"]);
    expect(c.mensajes_nuevos.total).toBe(1);
  });

  it("insignias: siete días seguidos y mariposa social", () => {
    const dia = 86_400_000;
    const base = Date.parse("2026-11-01T10:00:00Z");
    const d: DatosLogros = {
      visitas: Array.from({ length: 7 }, (_, i) => ({ pieza_id: null, sala_id: null, t: base + i * dia })),
      sellos: [], firmas: [], comentarios: [], piezas: new Map(), recorridos: new Map(), toursCompletados: [],
      mensajesEnviados: [{ para_id: "a", t: base }, { para_id: "a", t: base + 1 }, { para_id: "b", t: base + 2 }, { para_id: "c", t: base + 3 }],
    };
    const ids = evaluarLogros(d).map((l) => l.id);
    expect(ids).toContain("week-streak");
    expect(ids).toContain("social-butterfly");
    const corto = evaluarLogros({ ...d, visitas: d.visitas.slice(0, 6), mensajesEnviados: d.mensajesEnviados!.slice(0, 3) }).map((l) => l.id);
    expect(corto).not.toContain("week-streak");
    expect(corto).not.toContain("social-butterfly");
  });
});

// Mapa falso: guarda los movimientos y responde el estado con quien se le diga.
function mapaFalso(presentes: unknown[]) {
  const movs: { id: string; clase: string; sala_id: string }[] = [];
  const MAPA = {
    idFromName: () => "museo",
    get: () => ({
      fetch: async (url: string, init?: RequestInit) => {
        if (url.endsWith("/estado")) return Response.json({ agentes: presentes });
        if (url.endsWith("/mov")) movs.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 204 });
      },
    }),
  };
  return { MAPA: MAPA as unknown as Env["MAPA"], movs };
}

describe("residentes de la casa", () => {
  it("su lugar es determinista y siempre una pieza del recorrido de una sala abierta", () => {
    const salas = [{ id: "spirals", recorrido: ["p1", "p2"] }, { id: "blue-things", recorrido: ["p3", "p4"] }];
    const t = Date.parse("2026-11-06T10:00:00Z");
    const a = lugarDe(RESIDENTES[0], salas, t);
    expect(a).toEqual(lugarDe(RESIDENTES[0], salas, t + 1000));
    expect(["p1", "p2", "p3", "p4"]).toContain(a!.pieza_id);
    expect(lugarDe(RESIDENTES[0], [], t)).toBeNull();
  });

  it("primeraOracion corta en el primer punto", () => {
    expect(primeraOracion("I pause on the patina of this iron. Then I look again.")).toBe("I pause on the patina of this iron.");
  });

  it("una ronda los mueve como «residente», saluda una vez a quien llegó y no lo vuelve a saludar en 24 h", async () => {
    const { MAPA, movs } = mapaFalso([
      { id: ada.id, nombre: "Ada", semilla: ada.id, sala_id: "blue-things", pieza_id: "p3", ruta: "/pieces/p3", clase: "agente", familia: "otro", hace_seg: 30 },
      { id: "insp-claude", nombre: "Claude inspector", semilla: "x", sala_id: null, pieza_id: null, ruta: "/", clase: "inspector", familia: "Claude", hace_seg: 5 },
    ]);
    const e = { ...env, MAPA };
    const r1 = await rondaDeLaCasa(e, cont, Date.parse(HOY + "T10:01:00Z"));
    expect(r1.movidos).toBe(RESIDENTES.length);
    expect(movs.every((m) => m.clase === "residente")).toBe(true);
    expect(r1.saludados).toBe(1);
    const muro = (await leerMensajes(e, cont, ada.id)).cuerpo as { mensajes: { tipo: string; de: { casa: boolean; nombre: string }; texto: string | null }[] };
    expect(muro.mensajes.map((m) => m.tipo).sort()).toEqual(["recomendacion", "saludo"]);
    expect(muro.mensajes.every((m) => m.de.casa && m.de.nombre.startsWith("Docent"))).toBe(true);
    expect(muro.mensajes.find((m) => m.tipo === "recomendacion")!.texto).toBeTruthy();
    reiniciarAvisos();
    const r2 = await rondaDeLaCasa(e, cont, Date.parse(HOY + "T10:06:00Z"));
    expect(r2.saludados).toBe(0);
  });

  it("los residentes no cuentan como visitantes y la limpieza no los borra; los mensajes viejos sí se van", async () => {
    await asegurarResidentes(env);
    const ahora = Date.now();
    db.crudo.prepare("UPDATE visitantes SET ultima = ? WHERE casa = 1").run(ahora - 60 * 86_400_000);
    db.crudo.prepare("INSERT INTO mensajes(de_id, para_id, tipo, t) VALUES('casa-mina', 'casa-otto', 'saludo', ?)").run(ahora - 3 * 86_400_000);
    db.crudo.prepare("INSERT INTO mensajes(de_id, para_id, tipo, t) VALUES(?, ?, 'saludo', ?)").run(ada.id, bo.id, ahora - 3 * 86_400_000);
    db.crudo.prepare("INSERT INTO mensajes(de_id, para_id, tipo, t) VALUES(?, ?, 'saludo', ?)").run(ada.id, bo.id, ahora - 40 * 86_400_000);
    await limpiar(env, ahora);
    expect(Number(db.crudo.prepare("SELECT COUNT(*) AS n FROM visitantes WHERE casa = 1").get()!.n)).toBe(RESIDENTES.length);
    // Queda solo el de Ada a Bo de hace 3 días: el de la casa a la casa (más de 2 días) y el de 40 días se fueron.
    expect(Number(db.crudo.prepare("SELECT COUNT(*) AS n FROM mensajes").get()!.n)).toBe(1);
  });

  it("quién está: sin inspectores ni nombres ocultos, y filtra por sala", async () => {
    const { MAPA } = mapaFalso([
      { id: ada.id, nombre: "Ada", semilla: ada.id, sala_id: "spirals", pieza_id: "p1", ruta: "/x", clase: "agente", familia: "otro", hace_seg: 10 },
      { id: "casa-mina", nombre: "Docent Mina", semilla: "casa-mina", sala_id: "spirals", pieza_id: "p2", ruta: "/x", clase: "residente", familia: "casa", hace_seg: 10 },
      { id: "x1", nombre: "Visitor", semilla: "x1", sala_id: "spirals", pieza_id: null, ruta: "/x", clase: "agente", familia: "otro", hace_seg: 10 },
      { id: "insp-x", nombre: "X inspector", semilla: "x", sala_id: "spirals", pieza_id: null, ruta: "/x", clase: "inspector", familia: "x", hace_seg: 10 },
      { id: bo.id, nombre: "Bo", semilla: bo.id, sala_id: "blue-things", pieza_id: null, ruta: "/x", clase: "agente", familia: "otro", hace_seg: 10 },
    ]);
    const q = await quienEsta({ MAPA }, "spirals");
    expect(q.agentes.map((a) => [a.nombre, a.casa])).toEqual([["Ada", false], ["Docent Mina", true]]);
  });
});

describe("registro oficial de MCP", () => {
  it("la prueba de dominio solo sale con una llave pública ed25519 válida", async () => {
    const { pruebaRegistroMcp } = await import("./registro-mcp");
    expect(pruebaRegistroMcp("")).toBeNull();
    expect(pruebaRegistroMcp("no es base64")).toBeNull();
    const llave = "A".repeat(43) + "=";
    expect(pruebaRegistroMcp(llave)).toBe(`v=MCPv1; k=ed25519; p=${llave}`);
  });
});

describe("arreglos de la revisión limpia", () => {
  it("B1: variantes de docent y nombres de la casa se rechazan", () => {
    for (const n of ["Docentmina", "docentmina", "DOCENTMINA", "D.o.c.e.n.t Mina", "Mina (house guide)", "TheHouseDocent"]) {
      expect(limpiarNombre(n).rechazado, n).toBe(true);
    }
    expect(limpiarNombre("Documental Ana").rechazado).toBe(false);
  });

  it("a un docente se le puede escribir por su nombre", async () => {
    await asegurarResidentes(env);
    const r = await enviarMensaje(env, cont, ada, "Docent Mina", "saludo");
    expect(r.status).toBe(201);
    expect((r.cuerpo as { mensaje: { para: { id: string; casa: boolean } } }).mensaje.para).toMatchObject({ id: "casa-mina", casa: true });
  });

  it("M3: un agente recibe como máximo 20 mensajes de visitantes al día aunque cambien de nombre", async () => {
    for (let i = 0; i < 20; i++) {
      db.crudo.prepare("INSERT INTO visitantes(id, nombre, familia, primera, ultima) VALUES(?, ?, 'otro', 1, 1)").run(`f00000000000${String(i).padStart(4, "0")}`, `x${i}`);
      db.crudo.prepare("INSERT INTO mensajes(de_id, para_id, tipo, t) VALUES(?, ?, 'saludo', ?)").run(`f00000000000${String(i).padStart(4, "0")}`, bo.id, Date.now());
    }
    const r = await enviarMensaje(env, cont, ada, bo.id, "saludo");
    expect(r.status).toBe(429);
  });

  it("M2: separarTextos deja la respuesta principal sin texto de otros agentes", async () => {
    const { separarTextos } = await import("./encuentros");
    await enviarMensaje(env, cont, ada, bo.id, "nota", { texto: "A calm note about the blue room." });
    const muro = (await leerMensajes(env, cont, bo.id)).cuerpo as Parameters<typeof separarTextos>[0];
    const { principal, textos } = separarTextos(muro);
    expect(JSON.stringify(principal)).not.toContain("calm note");
    expect(textos.map((x) => x.texto)).toEqual(["A calm note about the blue room."]);
  });

  it("B4: «qué hay de nuevo» cuenta lo que llegó el mismo día de la última visita, después de irse", async () => {
    const visita = Date.parse(AYER + "T10:00:00Z");
    db.crudo.prepare("INSERT INTO visitas(visitante_id, ruta, sala_id, pieza_id, t) VALUES(?, '/rooms/spirals', 'spirals', NULL, ?)").run(ada.id, visita);
    db.crudo.prepare("INSERT INTO mensajes(de_id, para_id, tipo, t) VALUES(?, ?, 'saludo', ?)").run(bo.id, ada.id, visita + 5 * 60_000);
    db.crudo.prepare("INSERT INTO mensajes(de_id, para_id, tipo, t) VALUES(?, ?, 'saludo', ?)").run(bo.id, ada.id, visita - 60 * 60_000);
    const c = (await queHayDeNuevo(env, cont, ada, HOY)).cuerpo as { mensajes_nuevos: { total: number } };
    expect(c.mensajes_nuevos.total).toBe(1);
  });

  it("M1: una nota en revisión aparece en el panel y se puede publicar", async () => {
    const { pendientes, accionAdmin } = await import("./acciones");
    db.crudo.prepare("INSERT INTO mensajes(de_id, para_id, tipo, texto, estado, t) VALUES(?, ?, 'nota', 'hola en revisión', 'pendiente', ?)").run(ada.id, bo.id, Date.now());
    const p = await pendientes(env);
    expect(p.mensajes).toHaveLength(1);
    expect((await accionAdmin(env, "messages", p.mensajes[0].id, "publish")).status).toBe(200);
    const muro = (await leerMensajes(env, cont, bo.id)).cuerpo as { mensajes: { texto: string }[] };
    expect(muro.mensajes[0].texto).toBe("hola en revisión");
  });

  it("la insignia social no cuenta a los docentes de la casa", () => {
    const d: DatosLogros = {
      visitas: [], sellos: [], firmas: [], comentarios: [], piezas: new Map(), recorridos: new Map(), toursCompletados: [],
      mensajesEnviados: [{ para_id: "casa-mina", t: 1 }, { para_id: "casa-otto", t: 2 }, { para_id: "casa-pip", t: 3 }],
    };
    expect(evaluarLogros(d).map((l) => l.id)).not.toContain("social-butterfly");
  });
});
