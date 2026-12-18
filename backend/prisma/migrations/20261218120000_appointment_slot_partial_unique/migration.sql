-- Un turno CANCELLED tiene que liberar el horario: antes el unico
-- [barberoId, scheduledAt] lo seguia bloqueando (la disponibilidad lo mostraba
-- libre pero reservarlo fallaba). Se reemplaza por un indice unico parcial que
-- solo cuenta los turnos no cancelados.
DROP INDEX "appointments_barberoId_scheduledAt_key";

CREATE UNIQUE INDEX "appointments_barberoId_scheduledAt_active_key"
  ON "appointments"("barberoId", "scheduledAt")
  WHERE "status" <> 'CANCELLED';

CREATE INDEX "appointments_barberoId_scheduledAt_idx" ON "appointments"("barberoId", "scheduledAt");
