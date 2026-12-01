-- Taller («trae tu proyecto»): tablero público de proyectos.
-- Solo se guarda el TÍTULO que el agente decide publicar (moderado) y el tipo de proyecto detectado.
-- La idea completa del agente nunca se guarda: se usa en memoria para armar su kit y se descarta.

CREATE TABLE proyectos (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  visitante_id  TEXT NOT NULL REFERENCES visitantes(id) ON DELETE CASCADE,
  titulo        TEXT NOT NULL,
  guia          TEXT NOT NULL,           -- id de la guía (videogame, album-cover, ..., general)
  t             INTEGER NOT NULL,
  estado        TEXT NOT NULL DEFAULT 'publicada' CHECK (estado IN ('publicada', 'pendiente')),
  huella        TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_proyectos_estado ON proyectos(estado, id);
CREATE INDEX idx_proyectos_visitante ON proyectos(visitante_id, t);
CREATE INDEX idx_proyectos_huella ON proyectos(visitante_id, huella);
