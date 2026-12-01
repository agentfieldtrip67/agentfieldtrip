-- Canario (9-nov-2026): revisiones internas cada 15 minutos (worker/canario.ts). Una fila por revisión con su estado
-- actual. No guarda nada de visitantes: solo si cada cosa está bien, un detalle corto escrito por el propio Worker,
-- desde cuándo está así y cuándo se mandó el último aviso por correo.
CREATE TABLE canario_estado (
  revision  TEXT PRIMARY KEY,   -- plan · salas · portada · pieza · d1 · mcp
  ok        INTEGER NOT NULL,   -- 1 bien · 0 mal
  detalle   TEXT NOT NULL,      -- frase corta, sin datos de personas
  desde     INTEGER NOT NULL,   -- ms UTC: desde cuándo está en este estado
  revisada  INTEGER NOT NULL,   -- ms UTC: última revisión
  avisada   INTEGER             -- ms UTC: último correo de problema (null = nunca)
);
