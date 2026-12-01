// Revisa KIT-REDES.html: ningún texto pasa su límite, todas las imágenes cargan, sin desborde a 375 px.
// Uso: node herramientas/kit_redes/revisar_kit.mjs   (sale con código 1 si algo falla)
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const KIT = path.join(RAIZ, 'entregables', 'kit-redes');
const url = pathToFileURL(path.join(KIT, 'KIT-REDES.html')).href;

const b = await chromium.launch();
let fallas = 0;
for (const ancho of [1280, 375]) {
  const p = await b.newPage({ viewport: { width: ancho, height: 900 } });
  await p.goto(url, { waitUntil: 'load' });
  const r = await p.evaluate(() => ({
    cuentas: [...document.querySelectorAll('.copiar[data-limite]')].map((c) => ({
      que: c.querySelector('.versal').textContent, n: [...c.querySelector('.texto').textContent].length, lim: Number(c.dataset.limite),
    })),
    rotas: [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src')),
    desborde: document.documentElement.scrollWidth - window.innerWidth,
  }));
  if (ancho === 1280) for (const c of r.cuentas) { const ok = c.n <= c.lim; if (!ok) fallas++; console.log(ok ? '  ok' : '  PASA', `${c.n}/${c.lim}`, c.que); }
  if (r.rotas.length) { fallas++; console.log('Imágenes rotas:', r.rotas); }
  if (r.desborde > 0) { fallas++; console.log(`Desborde horizontal a ${ancho}px: ${r.desborde}px`); }
  await p.screenshot({ path: path.join(process.env.TEMP || '.', `kit-redes-${ancho}.png`), fullPage: false });
  await p.close();
}
await b.close();
console.log(fallas ? `${fallas} falla(s)` : 'Sin fallas');
process.exit(fallas ? 1 : 0);
