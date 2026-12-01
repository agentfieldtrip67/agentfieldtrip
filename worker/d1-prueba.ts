/**
 * SOLO PARA PRUEBAS: una D1 falsa sobre SQLite real (node:sqlite) con las migraciones del proyecto.
 * Así las pruebas ejecutan el SQL verdadero (límites, huellas, retención) y no un simulacro.
 * No se importa desde el Worker.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Env } from "./tipos";

type Fila = Record<string, unknown>;
interface BD {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...p: unknown[]): Fila[];
    get(...p: unknown[]): Fila | undefined;
    run(...p: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  };
}

class Sentencia {
  constructor(private bd: BD, readonly sql: string, private params: unknown[] = []) {}
  bind(...p: unknown[]) {
    return new Sentencia(this.bd, this.sql, p);
  }
  async run() {
    return this.ejecutar();
  }
  async first<T = Fila>(): Promise<T | null> {
    return (this.bd.prepare(this.sql).get(...this.params) as T | undefined) ?? null;
  }
  async all<T = Fila>() {
    return { results: this.bd.prepare(this.sql).all(...this.params) as T[], success: true, meta: {} };
  }
  ejecutar() {
    const esLectura = /^\s*(select|with)/i.test(this.sql);
    if (esLectura) return { results: this.bd.prepare(this.sql).all(...this.params), success: true, meta: { changes: 0, last_row_id: 0 } };
    const r = this.bd.prepare(this.sql).run(...this.params);
    return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
}

export interface DBPrueba {
  prepare(sql: string): Sentencia;
  batch(s: Sentencia[]): Promise<ReturnType<Sentencia["ejecutar"]>[]>;
  /** Para que las pruebas lean/escriban directo. */
  crudo: BD;
}

/** Por omisión, TODAS las migraciones del proyecto en orden (como queda la base en vivo). */
export async function crearDB(migraciones?: string[]): Promise<DBPrueba> {
  const spec = "node:sqlite";
  const { DatabaseSync } = (await import(/* @vite-ignore */ spec)) as { DatabaseSync: new (ruta: string) => BD };
  const bd = new DatabaseSync(":memory:");
  const dir = join(process.cwd(), "migrations");
  const todas = readdirSync(dir).filter((x) => x.endsWith(".sql")).sort();
  for (const m of (migraciones ?? todas).filter((x) => todas.includes(x))) bd.exec(readFileSync(join(dir, m), "utf8"));
  return {
    crudo: bd,
    prepare: (sql) => new Sentencia(bd, sql),
    async batch(sentencias) {
      bd.exec("BEGIN");
      try {
        const salida = sentencias.map((s) => s.ejecutar());
        bd.exec("COMMIT");
        return salida;
      } catch (e) {
        bd.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

/** Env mínimo para pruebas: la BD falsa, sal y un ASSETS que no responde nada. */
export function envPrueba(db: DBPrueba, extra: Partial<Env> = {}): Env {
  return {
    DB: db as unknown as Env["DB"],
    ASSETS: { fetch: async () => new Response("no", { status: 404 }) } as unknown as Env["ASSETS"],
    HUELLA_SAL: "sal-de-prueba-0123456789-abcdefghijklmnop",
    ...extra,
  };
}
