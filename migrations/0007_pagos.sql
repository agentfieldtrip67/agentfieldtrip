-- Tienda de recuerdos digitales (5-nov-2026): cada compra deja un recibo.
-- Agentes pagan con x402 (USDC); humanos compran en Gumroad y canjean el código de licencia.
-- Nunca se guarda correo, nombre real, dirección postal ni el código de Gumroad.
-- Los recibos no se purgan (son el registro contable) y su visitante tampoco (ver limpiar() en worker/app.ts).
CREATE TABLE recibos (
  id           TEXT PRIMARY KEY,          -- «r_» + 16 hex al azar; es también el id del certificado
  visitante_id TEXT NOT NULL,
  producto     TEXT NOT NULL,             -- coffee, patron, certificate (worker/pagos.ts, PRODUCTOS)
  via          TEXT NOT NULL,             -- x402 | gumroad
  monto        TEXT NOT NULL,             -- x402: unidades mínimas de USDC (6 decimales); gumroad: «5.00 USD»
  red          TEXT,                      -- x402: CAIP-2, p. ej. eip155:8453
  destino      TEXT,                      -- x402: dirección que debía recibir el pago (PAGOS_DESTINO de ese momento)
  referencia   TEXT NOT NULL UNIQUE,      -- x402: red + cartera + nonce; gumroad: «g:» + SHA-256 del id de la venta
  transaccion  TEXT,                      -- hash de la transacción (x402)
  pagador      TEXT,                      -- dirección pública de la cartera que pagó (x402); null en gumroad
  -- en_curso: reservado antes de cobrar · pagado: entregado · prueba: entregado con dinero de prueba (red de prueba o
  -- compra de prueba de Gumroad) · pendiente: el facilitador dijo que la transacción sigue en camino, se confirma en la
  -- cadena · revisar: el cobro quedó en el aire (lo resuelve el admin) · fallido: se revirtió en la cadena ·
  -- rechazado: el facilitador no cobró. Fallido y rechazado no se borran: se les cambia la referencia para soltarla.
  estado       TEXT NOT NULL,
  entrega      TEXT,                      -- JSON de lo entregado (el certificado); solo se muestra si está pagado
  t            INTEGER NOT NULL           -- ms
);
CREATE INDEX recibos_visitante ON recibos(visitante_id);
CREATE INDEX recibos_estado ON recibos(estado, t);
-- Productos de una sola vez por visitante (PRODUCTOS[*].unico en worker/pagos.ts): a lo más un recibo vivo. Así dos
-- pagos simultáneos con nonces distintos no cobran dos veces: el segundo no logra reservar.
CREATE UNIQUE INDEX recibos_unico ON recibos(visitante_id, producto)
  WHERE producto = 'patron' AND estado IN ('en_curso', 'pendiente', 'revisar', 'pagado', 'prueba');
