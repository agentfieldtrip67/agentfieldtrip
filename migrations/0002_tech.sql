-- Tech desk: titulares y repos de IA. Solo titulo, enlace, fuente y fecha (nunca el texto del articulo).
-- Los tiempos son milisegundos desde 1970 (UTC).

CREATE TABLE tech_items (
  id         TEXT PRIMARY KEY,      -- 16 hex: SHA-256 de la URL
  fuente     TEXT NOT NULL,         -- id de la fuente (ver worker/tech-fuentes.ts)
  categoria  TEXT NOT NULL CHECK (categoria IN ('lab', 'research', 'news', 'tools')),
  titulo     TEXT NOT NULL,
  url        TEXT NOT NULL,
  fecha      INTEGER NOT NULL,      -- fecha de publicacion
  visto      INTEGER NOT NULL       -- ultima vez que el cron lo vio
);
CREATE INDEX idx_tech_items_fecha ON tech_items(fecha DESC);
CREATE INDEX idx_tech_items_fuente ON tech_items(fuente, fecha DESC);
CREATE INDEX idx_tech_items_categoria ON tech_items(categoria, fecha DESC);

CREATE TABLE tech_repos (
  id           TEXT PRIMARY KEY,    -- owner/repo
  nombre       TEXT NOT NULL,
  descripcion  TEXT NOT NULL DEFAULT '',
  estrellas    INTEGER NOT NULL,
  lenguaje     TEXT NOT NULL DEFAULT '',
  url          TEXT NOT NULL,
  creado       INTEGER NOT NULL,
  visto        INTEGER NOT NULL
);
CREATE INDEX idx_tech_repos_estrellas ON tech_repos(estrellas DESC);
