import type { DayOfWeek } from '@prisma/client';

// Unico lugar donde se convierte entre instantes (UTC, como los guarda la base)
// y fecha/hora del negocio. Nada de esto depende de la zona horaria del proceso:
// en desarrollo suele ser Argentina, pero en produccion Node corre en UTC.
// Argentina es UTC-3 todo el año, sin horario de verano.
export const BUSINESS_TIMEZONE = 'America/Argentina/Buenos_Aires';
const UTC_OFFSET = '-03:00';
const UTC_OFFSET_MS = -3 * 60 * 60 * 1000;

const DAY_OF_WEEK_BY_JS_INDEX: DayOfWeek[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** "YYYY-MM-DD" + "HH:mm" del negocio -> instante. */
export function businessDateTime(date: string, time: string): Date {
  return new Date(`${date}T${time}:00${UTC_OFFSET}`);
}

export function businessDayStart(day: string): Date {
  return new Date(`${day}T00:00:00${UTC_OFFSET}`);
}

export function businessDayEnd(day: string): Date {
  return new Date(`${day}T23:59:59.999${UTC_OFFSET}`);
}

/** Instante -> fecha y hora del negocio. */
export function toBusinessDateTime(instant: Date): { date: string; time: string } {
  const iso = new Date(instant.getTime() + UTC_OFFSET_MS).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** Dia del negocio ("YYYY-MM-DD") al que pertenece un instante. */
export function businessDayKey(instant: Date): string {
  return toBusinessDateTime(instant).date;
}

/** Dia de la semana de una fecha calendario "YYYY-MM-DD". */
export function dayOfWeekOf(date: string): DayOfWeek {
  return DAY_OF_WEEK_BY_JS_INDEX[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/** Filtro Prisma por rango de dias (inclusive); undefined si no hay limites. */
export function businessDayFilter(from?: string, to?: string): { gte?: Date; lte?: Date } | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: businessDayStart(from) } : {}),
    ...(to ? { lte: businessDayEnd(to) } : {}),
  };
}

/** Rango de un reporte: por defecto, del primer dia del mes en curso hasta ahora. */
export function reportRange(query: { dateFrom?: string; dateTo?: string }, now = new Date()): { from: Date; to: Date } {
  return {
    from: businessDayStart(query.dateFrom ?? `${businessDayKey(now).slice(0, 7)}-01`),
    to: query.dateTo ? businessDayEnd(query.dateTo) : now,
  };
}

/** "lunes, 21 de diciembre, 03:00 p. m." */
export function formatBusinessDateLong(instant: Date): string {
  return instant.toLocaleString('es-AR', {
    timeZone: BUSINESS_TIMEZONE,
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** "21/12, 03:00 p. m." */
export function formatBusinessDateShort(instant: Date): string {
  return instant.toLocaleString('es-AR', {
    timeZone: BUSINESS_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
