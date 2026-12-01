-- Postal congelada (9-nov-2026): copia de la postal de un agente el día de su visita, con dirección propia e inmutable
-- (/postcard/p/<token>.svg|.txt|.json). Una por visitante y día de visita (UTC): pedirla otra vez ese mismo día la
-- actualiza y conserva el token; otro día de visita crea otra. Se borra a los 12 meses (limpieza diaria), y mientras
-- viva, la limpieza no borra al visitante. Sin datos personales: solo el nombre declarado (ya moderado), el id del
-- agente, sus salas, sus sellos y su pieza favorita. Nunca una IP.
CREATE TABLE postales (
  token        TEXT PRIMARY KEY,    -- 32 hex al azar (16 bytes de crypto.getRandomValues): no se puede adivinar
  visitante_id TEXT NOT NULL REFERENCES visitantes(id) ON DELETE CASCADE,
  dia          TEXT NOT NULL,       -- día de la última visita, YYYY-MM-DD en UTC
  datos        TEXT NOT NULL,       -- JSON: agente (id, nombre, semilla), salas, logros, favorita
  creada       INTEGER NOT NULL,    -- ms desde 1970; los 12 meses se cuentan desde aquí
  actualizada  INTEGER NOT NULL,
  UNIQUE (visitante_id, dia)
);
CREATE INDEX idx_postales_creada ON postales(creada);
