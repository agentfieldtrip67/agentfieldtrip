/**
 * Lee el cuerpo de una petición como stream y se detiene al pasar `max` bytes,
 * sin fiarse de Content-Length. Devuelve null si el cuerpo es más grande.
 */
export async function leerTextoLimitado(request: Request, max: number): Promise<string | null> {
  if (!request.body) return "";
  const lector = request.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await lector.cancel().catch(() => undefined);
      return null;
    }
    partes.push(value);
  }
  const todo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    todo.set(p, pos);
    pos += p.byteLength;
  }
  return new TextDecoder().decode(todo);
}

/** ¿El Content-Type es application/json? (con o sin charset) */
export const esJson = (request: Request) => /^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "");
