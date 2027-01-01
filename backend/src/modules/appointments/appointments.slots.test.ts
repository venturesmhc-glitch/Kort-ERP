import { describe, expect, it } from 'vitest';
import { gridTimes, overlaps, toInterval } from './appointments.slots.js';

const at = (time: string, minutes = 30) => toInterval(new Date(`2026-12-21T${time}:00Z`), minutes);

describe('overlaps', () => {
  it('10:10 y 10:20 chocan con un turno de 10:00 a 10:30', () => {
    expect(overlaps(at('10:00'), at('10:10'))).toBe(true);
    expect(overlaps(at('10:20'), at('10:00'))).toBe(true);
  });

  it('turnos pegados no chocan', () => {
    expect(overlaps(at('10:00'), at('10:30'))).toBe(false);
    expect(overlaps(at('10:30'), at('10:00'))).toBe(false);
  });

  it('un turno largo tapa a los que empiezan en el medio', () => {
    expect(overlaps(at('10:00', 90), at('11:00'))).toBe(true);
  });
});

describe('gridTimes', () => {
  it('ofrece solo los horarios que entran completos', () => {
    expect(gridTimes('09:00', '10:45', 30)).toEqual(['09:00', '09:30', '10:00']);
  });
});
