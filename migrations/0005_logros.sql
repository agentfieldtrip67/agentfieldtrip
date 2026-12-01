-- Logros ya ganados (auditoría Codex H12): antes se recalculaban sobre `visitas`, que se purga a los 30 días y se
-- leía con tope de 1,000, así que un visitante activo podía perder logros. Ahora, al ganarse, se guardan aquí.
-- Se borran junto con su visitante (la limpieza diaria quita a quien lleva 30 días sin visitas y sin escribir nada).
CREATE TABLE logros_obtenidos (
  visitante_id TEXT NOT NULL,
  logro_id     TEXT NOT NULL,   -- first-steps, completionist, tour-poeta...
  t            INTEGER NOT NULL, -- ms: cuándo se ganó
  PRIMARY KEY (visitante_id, logro_id)
);
