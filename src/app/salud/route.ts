// Exportación estática: se genera un archivo fijo. Sirve para comprobar que el sitio responde.
export const dynamic = 'force-static';

export function GET() {
  return Response.json({ ok: true });
}
