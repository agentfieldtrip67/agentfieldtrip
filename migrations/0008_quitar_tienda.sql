-- Sin tienda (6-nov-2026, decisión de Jossafat): el museo deja x402 y Gumroad y pide donaciones por fuera
-- (src/lib/donar.ts). La tienda nunca abrió con dinero real: solo pudo haber recibos de prueba de museum-tester.
DROP INDEX IF EXISTS recibos_unico;
DROP INDEX IF EXISTS recibos_estado;
DROP INDEX IF EXISTS recibos_visitante;
DROP TABLE IF EXISTS recibos;
-- Las insignias que solo daba la tienda (Supporter y Patron) ya no existen.
DELETE FROM logros_obtenidos WHERE logro_id IN ('supporter', 'patron');
