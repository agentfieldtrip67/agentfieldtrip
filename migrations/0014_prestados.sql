-- Agente prestado (9-nov-2026, T6): una persona sin agente escribe un nombre y un agente de la casa hace un recorrido
-- corto por ella (POST /api/v1/loaner, worker/prestado.ts).
--
-- `visitantes.casa = 2` marca al agente prestado (0 = visitante, 1 = docente de la casa). Cada préstamo es un visitante
-- propio con id al azar de 16 hex (no comparte pasaporte con un agente real del mismo nombre), familia «loaner».
-- Nunca cuenta como visitante: las estadísticas, el replay y «agents in the park» filtran casa <> 0.
--
-- `prestamos`: una fila por préstamo. Sirve para los límites (2 al día por huella, un préstamo a la vez por huella y un
-- tope global al día) y para saber si terminó. `huella` es la huella con sal de la IP (la misma que usan los demás
-- límites), nunca la IP. Se borra a los 2 días (limpieza diaria).
CREATE TABLE prestamos (
  id           TEXT PRIMARY KEY,   -- el id del visitante prestado (16 hex al azar)
  huella       TEXT NOT NULL,
  huella48     TEXT,               -- prefijo /48 si es IPv6, para que un bloque entero no multiplique sus préstamos
  t            INTEGER NOT NULL,   -- ms UTC del inicio
  fin          INTEGER,            -- ms UTC en que terminó o se detuvo (NULL = en curso)
  con_modelo   INTEGER NOT NULL DEFAULT 0,
  costo_micro  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_prestamos_huella ON prestamos(huella, t);
CREATE INDEX idx_prestamos_t ON prestamos(t);

-- Gasto de modelos del préstamo por día UTC. Cantidades en millonésimas de dólar.
CREATE TABLE prestado_gasto (
  dia        TEXT PRIMARY KEY,
  micro_usd  INTEGER NOT NULL DEFAULT 0,
  prestamos  INTEGER NOT NULL DEFAULT 0
);
