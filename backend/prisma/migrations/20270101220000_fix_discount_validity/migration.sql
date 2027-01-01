-- La vigencia se guardaba como medianoche UTC del dia elegido (las 21:00 del dia
-- anterior en Argentina). Pasa a cubrir los dias completos en hora argentina:
-- desde las 00:00 del primero (03:00 UTC) hasta las 23:59:59.999 del ultimo.
-- Solo toca las fechas guardadas con el criterio viejo (medianoche UTC exacta).
UPDATE "discounts"
SET "validFrom" = "validFrom" + INTERVAL '3 hours'
WHERE "validFrom" = date_trunc('day', "validFrom");

UPDATE "discounts"
SET "validUntil" = "validUntil" + INTERVAL '1 day 3 hours' - INTERVAL '1 millisecond'
WHERE "validUntil" = date_trunc('day', "validUntil");
