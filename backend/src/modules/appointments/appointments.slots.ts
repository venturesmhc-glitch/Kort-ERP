// Logica pura (sin base de datos) de horarios: grilla de atencion y choques.

export const MINUTE_MS = 60_000;

/** Intervalo [start, end) en milisegundos. */
export interface Interval {
  start: number;
  end: number;
}

export function toInterval(startsAt: Date, durationMinutes: number): Interval {
  const start = startsAt.getTime();
  return { start, end: start + durationMinutes * MINUTE_MS };
}

/** Un turno que termina a las 10:30 no choca con otro que empieza a las 10:30. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function toTimeString(minutes: number): string {
  const hours = Math.floor(minutes / 60).toString().padStart(2, '0');
  const mins = (minutes % 60).toString().padStart(2, '0');
  return `${hours}:${mins}`;
}

/** Horarios "HH:mm" que se ofrecen: uno cada slotMinutes, solo los que entran completos. */
export function gridTimes(startTime: string, endTime: string, slotMinutes: number): string[] {
  const times: string[] = [];
  const end = toMinutes(endTime);
  for (let minutes = toMinutes(startTime); minutes + slotMinutes <= end; minutes += slotMinutes) {
    times.push(toTimeString(minutes));
  }
  return times;
}
