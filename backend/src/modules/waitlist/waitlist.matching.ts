// Logica pura (sin base de datos) de la lista de espera: a quien le toca un
// hueco liberado. Separada del service para poder testearla sin Prisma.

export const BUSINESS_UTC_OFFSET_HOURS = -3;

export interface FreedSlot {
  barberoId: string;
  scheduledAt: Date;
  /** Duracion del hueco en minutos (la del turno liberado / slotMinutes). */
  durationMinutes: number;
}

export interface WaitlistCandidate {
  id: string;
  /** YYYY-MM-DD en hora de Argentina. */
  date: string;
  /** Franja "HH:mm" [timeFrom, timeTo). */
  timeFrom: string;
  timeTo: string;
  /** null = cualquier profesional. */
  barberoId: string | null;
  createdAt: Date;
  /** Duracion que necesita el servicio elegido (minutos). */
  serviceMinutes: number;
}

// La barberia opera en horario de Argentina (UTC-3, sin horario de verano, ver
// appointments.service.ts). Convierte un instante a la fecha/hora local del
// negocio sin depender de la zona horaria del proceso.
export function toBusinessDateTime(instant: Date): { date: string; time: string } {
  const shifted = new Date(instant.getTime() + BUSINESS_UTC_OFFSET_HOURS * 60 * 60 * 1000);
  const iso = shifted.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

// Duracion que necesita un servicio. Hoy los turnos duran lo mismo para todos
// los servicios (AppointmentSettings.slotMinutes) y los tipos de corte no
// tienen duracion propia; si un item de Parametrizados trae
// metadata.durationMinutes (numero) se respeta, y si no se asume que entra en
// un turno.
export function serviceDurationMinutes(metadata: unknown, fallbackMinutes: number): number {
  if (metadata && typeof metadata === 'object' && 'durationMinutes' in metadata) {
    const value = (metadata as { durationMinutes: unknown }).durationMinutes;
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return fallbackMinutes;
}

export function entryMatchesSlot(entry: WaitlistCandidate, slot: FreedSlot): boolean {
  const { date, time } = toBusinessDateTime(slot.scheduledAt);
  if (entry.date !== date) return false;
  if (time < entry.timeFrom || time >= entry.timeTo) return false;
  if (entry.barberoId !== null && entry.barberoId !== slot.barberoId) return false;
  if (entry.serviceMinutes > slot.durationMinutes) return false;
  return true;
}

// Compatibles con el hueco, en orden de llegada (el primero anotado, primero).
export function pickCompatibleEntries<T extends WaitlistCandidate>(entries: T[], slot: FreedSlot): T[] {
  return entries
    .filter((entry) => entryMatchesSlot(entry, slot))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
}

// Franjas que ofrece el sitio publico.
export const WAITLIST_RANGES = {
  MANANA: { timeFrom: '00:00', timeTo: '13:00' },
  TARDE: { timeFrom: '13:00', timeTo: '20:00' },
  NOCHE: { timeFrom: '20:00', timeTo: '24:00' },
  CUALQUIERA: { timeFrom: '00:00', timeTo: '24:00' },
} as const;
