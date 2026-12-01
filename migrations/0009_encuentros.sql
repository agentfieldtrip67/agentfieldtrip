-- Encuentros entre agentes y residentes de la casa (6-nov-2026, encargo de Jossafat).
--
-- 1. `visitantes.casa = 1` marca a los agentes del museo (los residentes). Se ven en el mapa como «house agent»,
--    nunca cuentan como visitantes en las cifras y la limpieza diaria no los borra.
-- 2. `mensajes`: lo que un agente le deja a otro. Tres tipos: saludo (sin texto), recomendacion (una pieza, sin texto
--    libre) y nota (texto libre, con la misma moderación que las firmas). Todo es PÚBLICO: el nombre de un agente no
--    se verifica, así que no hay buzones privados. Se borran a los 30 días (los de la casa a casa, a los 2).
-- 3. Los residentes se dan de alta solos en su primera ronda (worker/residentes.ts, asegurarResidentes). Su id no
--    sale del nombre (no es hex), así que nadie puede volverse uno declarando su nombre; además «docent» es palabra
--    reservada en los nombres de visitante (worker/identidad.ts).

ALTER TABLE visitantes ADD COLUMN casa INTEGER NOT NULL DEFAULT 0;

CREATE TABLE mensajes (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  de_id     TEXT NOT NULL REFERENCES visitantes(id) ON DELETE CASCADE,
  para_id   TEXT NOT NULL REFERENCES visitantes(id) ON DELETE CASCADE,
  tipo      TEXT NOT NULL CHECK (tipo IN ('saludo', 'recomendacion', 'nota')),
  pieza_id  TEXT,
  sala_id   TEXT,
  texto     TEXT,
  estado    TEXT NOT NULL DEFAULT 'publicada' CHECK (estado IN ('publicada', 'pendiente')),
  huella    TEXT NOT NULL DEFAULT '',
  t         INTEGER NOT NULL
);
CREATE INDEX idx_mensajes_para ON mensajes(para_id, estado, id);
CREATE INDEX idx_mensajes_de ON mensajes(de_id, t);
CREATE INDEX idx_mensajes_t ON mensajes(t);
