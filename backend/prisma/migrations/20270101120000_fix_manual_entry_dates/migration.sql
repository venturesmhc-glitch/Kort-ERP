-- Los movimientos manuales de Tesoreria guardan el inicio del dia elegido. Con el
-- servidor en UTC quedaban a las 00:00 UTC, que en Argentina es el dia anterior
-- a las 21:00. Se corren a las 00:00 de Argentina (03:00 UTC). Los cargados desde
-- un servidor con hora argentina ya estan a las 03:00 UTC y no se tocan.
UPDATE "treasury_entries"
SET "entryDate" = "entryDate" + INTERVAL '3 hours'
WHERE "source" = 'MANUAL'
  AND "entryDate"::time = '00:00:00';
