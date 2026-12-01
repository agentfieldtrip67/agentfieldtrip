// Después de `next build`: quita los archivos .txt de navegación del cliente (payloads RSC).
// El sitio usa enlaces normales (<a>), así que nadie los pide; sin ellos Cloudflare sirve ~7,700
// archivos en vez de ~26,000 (el plan gratis acepta 20,000). robots.txt, .well-known/security.txt, la llave de IndexNow y los llms.txt de sección se conservan.
import { readdirSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const raiz = path.resolve('out');
let borrados = 0;
let bytes = 0;
// La llave de IndexNow (herramientas/indexnow.py) también es un .txt en la raíz y tiene que publicarse.
const CONSERVAR = new Set([
  path.join(raiz, 'robots.txt'),
  path.join(raiz, '.well-known', 'security.txt'),
  path.join(raiz, 'e2e2c74a40a0d26faa70ad930b4bf979.txt'),
]);

function recorrer(dir) {
  for (const nombre of readdirSync(dir)) {
    const ruta = path.join(dir, nombre);
    const info = statSync(ruta);
    if (info.isDirectory()) recorrer(ruta);
    // Los índices por sección para agentes (p. ej. /styles/llms.txt, de contenido/exportar.py) también se publican.
    else if (nombre.endsWith('.txt') && nombre !== 'llms.txt' && !CONSERVAR.has(ruta)) {
      bytes += info.size;
      unlinkSync(ruta);
      borrados++;
    }
  }
}

recorrer(raiz);
console.log(`limpiar-out: ${borrados} archivos .txt quitados (${Math.round(bytes / 1e6)} MB)`);
