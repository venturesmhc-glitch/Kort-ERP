import { describe, expect, it } from 'vitest';
import {
  businessDateTime,
  businessDayFilter,
  businessDayKey,
  dayOfWeekOf,
  formatBusinessDateLong,
  formatBusinessDateShort,
  reportRange,
} from './businessTime.js';

// 21:30 del 20/12 en Argentina ya es 21/12 en UTC.
const NOCHE = new Date('2026-12-21T00:30:00Z');

describe('hora del negocio', () => {
  it('un turno de las 10 se muestra a las 10, corra donde corra el servidor', () => {
    const turno = businessDateTime('2026-12-21', '10:00');
    expect(turno.toISOString()).toBe('2026-12-21T13:00:00.000Z');
    expect(formatBusinessDateShort(turno)).toMatch(/21\/12.*10:00/);
    expect(formatBusinessDateLong(turno)).toMatch(/lunes.*21.*diciembre.*10:00/);
  });

  it('lo que pasa a la noche cuenta para ese dia, no para el siguiente', () => {
    expect(businessDayKey(NOCHE)).toBe('2026-12-20');
    const dia20 = businessDayFilter('2026-12-20', '2026-12-20')!;
    expect(NOCHE >= dia20.gte! && NOCHE <= dia20.lte!).toBe(true);
    const dia21 = businessDayFilter('2026-12-21', '2026-12-21')!;
    expect(NOCHE >= dia21.gte!).toBe(false);
  });

  it('sin limites no filtra, y con uno solo aplica ese', () => {
    expect(businessDayFilter()).toBeUndefined();
    expect(businessDayFilter('2026-12-20')).toEqual({ gte: new Date('2026-12-20T03:00:00Z') });
  });

  it('el dia de la semana sale de la fecha calendario', () => {
    expect(dayOfWeekOf('2026-12-20')).toBe('SUN');
    expect(dayOfWeekOf('2026-12-21')).toBe('MON');
  });

  it('el rango por defecto arranca el 1 del mes argentino en curso', () => {
    // 1/1 01:00 UTC todavia es 31/12 en Argentina.
    const now = new Date('2027-01-01T01:00:00Z');
    expect(reportRange({}, now)).toEqual({ from: new Date('2026-12-01T03:00:00Z'), to: now });
  });
});
