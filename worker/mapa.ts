import { DurableObject } from "cloudflare:workers";
import {
  Difusor, EstadoMapa, MAX_WS_POR_IP, MAX_WS_TOTAL, PERIODO_SALIDAS_MS, controlarMensaje, toca, type AgenteMapa, type ControlCliente,
} from "./mapa-logica";
import { AVISO, type Env } from "./tipos";

interface Adjunto extends Partial<ControlCliente> {
  huella?: string;
}

/**
 * Mapa en vivo: UN Durable Object (nombre «museo») con WebSockets hibernables. Solo difunde: lo que mande un
 * cliente se ignora (y si manda mucho, se le cierra la conexión). Sin setInterval: los lotes de movimientos (uno por
 * segundo como máximo) y las salidas (una difusión por minuto como máximo) salen con la alarma del DO, que solo se
 * programa cuando hay algo pendiente; mientras nadie se mueve, el objeto hiberna.
 */
export class MapaEnVivo extends DurableObject<Env> {
  private mapa = new EstadoMapa({
    get: <T>(k: string) => this.ctx.storage.get<T>(k),
    put: async (k, v) => void (await this.ctx.storage.put(k, v)),
  });
  private difusor = new Difusor();
  private ultimasSalidas = 0;

  async fetch(request: Request): Promise<Response> {
    const ruta = new URL(request.url).pathname;
    if (ruta === "/ws") return this.conectar(request);
    if (ruta === "/mov" && request.method === "POST") return this.movimiento(request);
    if (ruta === "/ocultar" && request.method === "POST") return this.ocultar(request);
    if (ruta === "/estado") return Response.json({ agentes: await this.mapa.estado(Date.now()) });
    return new Response("not found", { status: 404 });
  }

  private async conectar(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket upgrade", { status: 426 });
    const abiertos = this.ctx.getWebSockets();
    const huella = request.headers.get("x-huella") ?? "";
    // Límite de conexiones: por huella de IP (que el Worker calcula con sal; nunca llega la IP) y en total.
    const deLaIp = huella ? abiertos.filter((w) => (w.deserializeAttachment() as Adjunto | null)?.huella === huella).length : 0;
    if (deLaIp >= MAX_WS_POR_IP || abiertos.length >= MAX_WS_TOTAL) return new Response("Too many connections", { status: 429, headers: { "retry-after": "60" } });

    const [cliente, servidor] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(servidor);
    servidor.serializeAttachment({ huella } satisfies Adjunto);
    servidor.send(JSON.stringify({ tipo: "estado", t: new Date().toISOString(), aviso: AVISO, agentes: await this.mapa.estado(Date.now()) }));
    return new Response(null, { status: 101, webSocket: cliente });
  }

  private async movimiento(request: Request): Promise<Response> {
    const a = (await request.json()) as AgenteMapa;
    const ahora = Date.now();
    const { difundir } = await this.mapa.mover(a, ahora);
    if (difundir) {
      const lote = this.difusor.agregar(a, ahora);
      if (lote) this.enviarLote(lote);
    }
    await this.programar(ahora);
    return new Response(null, { status: 204 });
  }

  /** Bloqueo desde el panel: el nombre que ya estaba en el mapa se reemplaza por «Visitor» y se avisa a los clientes. */
  private async ocultar(request: Request): Promise<Response> {
    const { id } = (await request.json()) as { id: string };
    this.difusor.ocultar(id); // también lo que espera en la cola sale ya oculto
    const agente = await this.mapa.ocultar(id);
    if (agente) this.enviarLote([agente]);
    return new Response(null, { status: 204 });
  }

  /** Programa UNA alarma: la del próximo lote pendiente o, si no hay, la de las salidas. */
  private async programar(ahora: number): Promise<void> {
    const lote = this.difusor.proximo(ahora);
    const salidas = (await this.mapa.haySeguidos()) ? Math.max(0, this.ultimasSalidas + PERIODO_SALIDAS_MS - ahora) : null;
    const espera = lote === null ? salidas : salidas === null ? lote : Math.min(lote, salidas);
    if (espera === null) return;
    const actual = await this.ctx.storage.getAlarm();
    if (actual === null || actual > ahora + espera) await this.ctx.storage.setAlarm(ahora + Math.max(espera, 50));
  }

  /** Alarma: envía el lote que esperaba y, si ya toca (una vez por minuto como máximo), difunde las salidas. */
  async alarm(): Promise<void> {
    const ahora = Date.now();
    const lote = this.difusor.vaciar(ahora);
    if (lote.length) this.enviarLote(lote);
    if (toca(this.ultimasSalidas, ahora)) {
      this.ultimasSalidas = ahora;
      const ids = await this.mapa.expirar(ahora);
      if (ids.length) this.difundir({ tipo: "salida", t: new Date().toISOString(), ids });
    }
    await this.programar(Date.now());
  }

  private enviarLote(lote: AgenteMapa[]) {
    const t = new Date().toISOString();
    this.difundir(
      lote.length === 1
        ? { tipo: "movimiento", t, aviso: AVISO, agente: { ...lote[0], hace_seg: 0 } }
        : { tipo: "movimientos", t, aviso: AVISO, agentes: lote.map((a) => ({ ...a, hace_seg: 0 })) },
    );
  }

  private difundir(mensaje: unknown) {
    const texto = JSON.stringify(mensaje);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(texto);
      } catch {
        /* una conexión caída no detiene la difusión */
      }
    }
  }

  // Es solo difusión: lo que escriba el cliente se ignora; si manda demasiado, se cierra su conexión.
  async webSocketMessage(ws: WebSocket, mensaje: string | ArrayBuffer): Promise<void> {
    const a = (ws.deserializeAttachment() as Adjunto | null) ?? {};
    const bytes = typeof mensaje === "string" ? new TextEncoder().encode(mensaje).byteLength : mensaje.byteLength;
    const { cerrar, estado } = controlarMensaje(a.n !== undefined && a.desde !== undefined ? { n: a.n, desde: a.desde } : null, bytes, Date.now());
    if (cerrar) {
      try {
        ws.close(1008, "This socket is broadcast-only");
      } catch {
        /* ya estaba cerrada */
      }
      return;
    }
    ws.serializeAttachment({ ...a, ...estado } satisfies Adjunto);
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code >= 1000 && code < 5000 && code !== 1005 && code !== 1006 && code !== 1015 ? code : 1000);
    } catch {
      /* ya estaba cerrada */
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011);
    } catch {
      /* ya estaba cerrada */
    }
  }
}
