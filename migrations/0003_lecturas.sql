-- Lecturas anonimas: un contador por dia y familia de cliente (sin visitante, sin IP, sin ruta).
CREATE TABLE lecturas (
  dia      TEXT NOT NULL,      -- YYYY-MM-DD (UTC)
  familia  TEXT NOT NULL,      -- ClaudeBot, curl, otro, web-bot-auth...
  n        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, familia)
);
