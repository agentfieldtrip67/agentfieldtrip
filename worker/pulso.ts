import { DurableObject } from "cloudflare:workers";
import {
  MINUTOS_CON_ORIGENES, MINUTOS_GUARDADOS, fusionar, minutoDe, resumir, validarLote, type Cubeta,
} from "./pulso-logica";
import type { Env } from "./tipos";

/** Cada cuánto poda la alarma mientras haya datos guardados. */
const PODA_CADA_MS = 10 * 60_000;

/**
 * Pulso del museo: UN Durable Object (nombre «museo») que junta los conteos por minuto que le mandan los isolates del
 * Worker (un lote cada 5 s como máximo por isolate, nunca uno por petición). Guarda 24 h de minutos en su SQLite;
 * los orígenes (país + red + programa, sin IPs) solo de la última hora. Solo lo lee el panel de admin.
 */
export class PulsoMuseo extends DurableObject<Env> {
  private minutos = new Map<number, Cubeta>();
  private ultimaPoda = 0;
  private alarmaPuesta = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS minutos (m INTEGER PRIMARY KEY, j TEXT NOT NULL)");
      const desde = minutoDe(Date.now()) - MINUTOS_GUARDADOS;
      for (const fila of this.ctx.storage.sql.exec<{ m: number; j: string }>("SELECT m, j FROM minutos WHERE m > ?", desde)) {
        try {
          this.minutos.set(fila.m, JSON.parse(fila.j) as Cubeta);
        } catch {
          /* fila rota: se ignora y se reescribe con el siguiente lote */
        }
      }
      // Al despertar también se poda: lo vencido no espera a que llegue otro lote.
      this.podar(minutoDe(Date.now()));
    });
  }

  /**
   * La retención (24 h; orígenes 1 h) no depende de que llegue tráfico: mientras haya minutos guardados, una alarma
   * poda cada 10 minutos (lo vencido se borra a más tardar 10 minutos después, como dice el aviso de privacidad).
   * No cada minuto: eso mantendría el objeto despierto todo el día y gastaría el tiempo de DO incluido en el plan.
   * Sin datos, la alarma ya no se vuelve a poner y el objeto hiberna.
   */
  async alarm(): Promise<void> {
    this.alarmaPuesta = false;
    this.podar(minutoDe(Date.now()));
    if (this.minutos.size > 0) await this.ponerAlarma();
  }

  private async ponerAlarma() {
    if (this.alarmaPuesta) return;
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + PODA_CADA_MS);
    this.alarmaPuesta = true;
  }

  async fetch(request: Request): Promise<Response> {
    const ruta = new URL(request.url).pathname;
    if (ruta === "/sumar" && request.method === "POST") {
      let crudo: unknown;
      try {
        crudo = await request.json();
      } catch {
        return new Response("bad json", { status: 400 });
      }
      this.sumar(validarLote(crudo, Date.now()), Date.now());
      await this.ponerAlarma();
      return new Response(null, { status: 204 });
    }
    if (ruta === "/resumen") {
      this.podar(minutoDe(Date.now()));
      return Response.json(resumir(this.minutos.values(), Date.now()));
    }
    return new Response("not found", { status: 404 });
  }

  private sumar(lote: Cubeta[], ahora: number) {
    for (const c of lote) {
      const previa = this.minutos.get(c.m);
      // Primero se guarda y después se toca la memoria: si la escritura falla, memoria y SQLite no se desfasan.
      const nueva = previa ? fusionar(structuredClone(previa), c) : c;
      this.ctx.storage.sql.exec("INSERT OR REPLACE INTO minutos (m, j) VALUES (?, ?)", c.m, JSON.stringify(nueva));
      this.minutos.set(c.m, nueva);
    }
    this.podar(minutoDe(ahora));
  }

  /** Una vez por minuto como máximo: borra lo de más de 24 h y quita los orígenes de lo de más de una hora. */
  private podar(m: number) {
    if (m === this.ultimaPoda) return;
    this.ultimaPoda = m;
    this.ctx.storage.sql.exec("DELETE FROM minutos WHERE m <= ?", m - MINUTOS_GUARDADOS);
    for (const [k, c] of this.minutos) {
      if (k <= m - MINUTOS_GUARDADOS) this.minutos.delete(k);
      else if (k <= m - MINUTOS_CON_ORIGENES && Object.keys(c.origenes).length) {
        const sin = { ...c, origenes: {} };
        this.ctx.storage.sql.exec("UPDATE minutos SET j = ? WHERE m = ?", JSON.stringify(sin), k);
        this.minutos.set(k, sin);
      }
    }
  }
}
