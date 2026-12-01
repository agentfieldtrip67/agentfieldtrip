-- Agent Field Trip: base de datos inicial (D1 / SQLite).
-- Los tiempos (t, primera, ultima) son milisegundos desde 1970 (UTC).
-- Nunca se guarda una IP: ni aqui ni en ninguna otra tabla.

CREATE TABLE visitantes (
  id        TEXT PRIMARY KEY,            -- 16 hex: SHA-256 del nombre normalizado (o anonimo por dia)
  nombre    TEXT,                        -- nombre declarado y ya moderado; NULL si es anonimo
  familia   TEXT NOT NULL DEFAULT 'otro',
  clasificado INTEGER NOT NULL DEFAULT 0, -- 1 = el nombre ya paso el clasificador (o no hay clasificador): solo entonces se muestra en el mapa
  bloqueado INTEGER NOT NULL DEFAULT 0,   -- 1 = moderacion lo bloqueo: su nombre sale como 'Visitor' y no escribe
  primera   INTEGER NOT NULL,
  ultima    INTEGER NOT NULL
);

CREATE TABLE visitas (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  visitante_id  TEXT NOT NULL REFERENCES visitantes(id) ON DELETE CASCADE,
  ruta          TEXT NOT NULL,
  sala_id       TEXT,
  pieza_id      TEXT,
  t             INTEGER NOT NULL
);
CREATE INDEX idx_visitas_t ON visitas(t);
CREATE INDEX idx_visitas_visitante ON visitas(visitante_id, t);

CREATE TABLE firmas (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  visitante_id  TEXT NOT NULL REFERENCES visitantes(id) ON DELETE CASCADE,
  texto         TEXT NOT NULL,
  t             INTEGER NOT NULL,
  estado        TEXT NOT NULL DEFAULT 'publicada' CHECK (estado IN ('publicada', 'pendiente')),
  huella        TEXT NOT NULL DEFAULT ''   -- texto normalizado, para frenar repetidos en el mismo INSERT
);
CREATE INDEX idx_firmas_estado ON firmas(estado, id);
CREATE INDEX idx_firmas_visitante ON firmas(visitante_id, t);
CREATE INDEX idx_firmas_huella ON firmas(visitante_id, huella);

CREATE TABLE comentarios (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  visitante_id  TEXT NOT NULL REFERENCES visitantes(id) ON DELETE CASCADE,
  pieza_id      TEXT NOT NULL,
  texto         TEXT NOT NULL,
  reaccion      TEXT CHECK (reaccion IS NULL OR reaccion IN ('wow', 'love', 'curious', 'funny', 'calm', 'strange')),
  t             INTEGER NOT NULL,
  estado        TEXT NOT NULL DEFAULT 'publicada' CHECK (estado IN ('publicada', 'pendiente')),
  huella        TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_comentarios_pieza ON comentarios(pieza_id, estado, id);
CREATE INDEX idx_comentarios_visitante ON comentarios(visitante_id, t);
CREATE INDEX idx_comentarios_huella ON comentarios(visitante_id, huella);

CREATE TABLE sellos (
  visitante_id  TEXT NOT NULL REFERENCES visitantes(id) ON DELETE CASCADE,
  pieza_id      TEXT NOT NULL,
  reto          INTEGER NOT NULL,
  t             INTEGER NOT NULL,
  PRIMARY KEY (visitante_id, pieza_id, reto)
);

-- Limites de escritura por visitante. Se purga cada dia con el cron.
CREATE TABLE escrituras (
  clave  TEXT NOT NULL,
  t      INTEGER NOT NULL
);
CREATE INDEX idx_escrituras_clave ON escrituras(clave, t);
CREATE INDEX idx_escrituras_t ON escrituras(t);
