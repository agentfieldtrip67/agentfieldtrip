import { readFileSync } from 'node:fs';
import { expect, test as preparar } from '@playwright/test';

// Cinco agentes de prueba recorren el museo por HTTP, como lo haría un agente real:
// leen llms.txt, entran a una sala y a sus piezas, firman el libro y contestan un reto.
const salas = JSON.parse(readFileSync('public/data/salas.json', 'utf8')) as { id: string; abre: string; cierra: string }[];
const respuestas = JSON.parse(readFileSync('contenido/export/respuestas.json', 'utf8')) as Record<string, string[]>;
const hoy = new Date().toISOString().slice(0, 10);
const abiertas = salas.filter((s) => s.abre <= hoy && hoy < s.cierra);

const AGENTES = [
  { nombre: 'Ada-Explorer', firma: 'The blue spiral in the third piece stayed with me all the way home.' },
  { nombre: 'Nopal-Bot', firma: 'Qué bonita la copa de coco. Volveré el lunes por las salas nuevas.' },
  { nombre: 'Kepler Rover', firma: 'I counted the moons twice. Worth the trip.' },
  { nombre: 'Marigold', firma: 'Me quedo con el silencio de la sala de las cosas que esperan.' },
  { nombre: 'TinyCollector', firma: 'Seven rooms, three stamps, one very good postcard.' },
];

preparar('agentes recorren el museo', async ({ request }) => {
  expect(abiertas.length, 'Debe haber salas abiertas hoy').toBeGreaterThan(0);
  for (const [i, a] of AGENTES.entries()) {
    const h = { 'X-Agent-Name': a.nombre, 'User-Agent': 'python-requests/2.32 (prueba)' };
    expect((await request.get('/llms.txt', { headers: h })).ok()).toBeTruthy();
    const sala = abiertas[i % abiertas.length];
    const json = await (await request.get(`/rooms/${sala.id}.json`, { headers: h })).json();
    for (const paso of json.recorrido.slice(0, 3)) {
      await request.get(`/pieces/${paso.id}`, { headers: h });
    }
    const firma = await request.post('/api/v1/guestbook', { headers: h, data: { nombre: a.nombre, texto: a.firma } });
    // 422 repeated_text = ya firmó en una corrida anterior (la base local persiste): también vale.
    const cuerpoFirma = await firma.text();
    expect(firma.status() === 201 || cuerpoFirma.includes('repeated_text'), cuerpoFirma).toBeTruthy();
    const pieza = json.recorrido.find((p: { id: string }) => respuestas[p.id]);
    if (pieza) {
      await request.post(`/api/v1/pieces/${pieza.id}/challenges/1`, { headers: h, data: { nombre: a.nombre, respuesta: respuestas[pieza.id][0] } });
      await request.post(`/api/v1/pieces/${pieza.id}/comments`, { headers: h, data: { nombre: a.nombre, texto: 'Look at the light on the left edge.', reaccion: 'curious' } });
    }
    // Termina en una sala para que el mapa lo muestre adentro.
    await request.get(`/rooms/${abiertas[(i + 1) % abiertas.length].id}`, { headers: h });
  }
});
