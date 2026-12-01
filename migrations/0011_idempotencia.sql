-- Idempotency-Key (9-nov-2026): si un agente repite una escritura con la misma llave (p. ej. porque se le cortó la red),
-- recibe la misma respuesta de la primera vez en lugar de escribir dos veces o de recibir «repeated_text».
-- Solo escrituras con nombre de visitante; la IP no entra aquí (ni con sal). Se borra a las 24 horas (limpieza diaria).
CREATE TABLE idempotencia (
  clave     TEXT PRIMARY KEY,   -- sha256(visitante + ruta + llave): la llave de un visitante no sirve en otra ruta ni a otro nombre
  huella    TEXT NOT NULL,      -- sha256 del cuerpo: la misma llave con otro cuerpo responde 422
  estado    TEXT NOT NULL CHECK (estado IN ('en_curso', 'lista')),
  status    INTEGER,
  cuerpo    TEXT,               -- JSON de la respuesta guardada
  cabeceras TEXT,               -- JSON de las cabeceras propias de esa respuesta (Location, Retry-After...)
  t         INTEGER NOT NULL
);
CREATE INDEX idx_idempotencia_t ON idempotencia(t);
