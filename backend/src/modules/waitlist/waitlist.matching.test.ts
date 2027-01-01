import { describe, expect, it } from 'vitest';
import {
  entryMatchesSlot,
  pickCompatibleEntries,
  serviceDurationMinutes,
  type WaitlistCandidate,
} from './waitlist.matching.js';
import { toBusinessDateTime } from '../../utils/businessTime.js';

// 2026-12-21 15:00 en Argentina (UTC-3) = 18:00 UTC.
const SLOT = { barberoId: 'b1', scheduledAt: new Date('2026-12-21T18:00:00Z'), durationMinutes: 30 };

function entry(overrides: Partial<WaitlistCandidate> = {}): WaitlistCandidate {
  return {
    id: 'e1',
    date: '2026-12-21',
    timeFrom: '13:00',
    timeTo: '20:00',
    barberoId: null,
    createdAt: new Date('2026-12-20T10:00:00Z'),
    serviceMinutes: 30,
    ...overrides,
  };
}

describe('toBusinessDateTime', () => {
  it('convierte a hora de Argentina sin depender de la zona del proceso', () => {
    expect(toBusinessDateTime(SLOT.scheduledAt)).toEqual({ date: '2026-12-21', time: '15:00' });
  });

  it('cruza de dia hacia atras (01:00 UTC = 22:00 del dia anterior)', () => {
    expect(toBusinessDateTime(new Date('2026-12-22T01:00:00Z'))).toEqual({ date: '2026-12-21', time: '22:00' });
  });
});

describe('serviceDurationMinutes', () => {
  it('usa metadata.durationMinutes si es un numero valido', () => {
    expect(serviceDurationMinutes({ durationMinutes: 45 }, 30)).toBe(45);
  });
  it('cae al fallback si no hay duracion o es invalida', () => {
    expect(serviceDurationMinutes(null, 30)).toBe(30);
    expect(serviceDurationMinutes({ durationMinutes: 'x' }, 30)).toBe(30);
    expect(serviceDurationMinutes({ durationMinutes: -5 }, 30)).toBe(30);
  });
});

describe('entryMatchesSlot', () => {
  it('acepta dia, franja y duracion compatibles con cualquier profesional', () => {
    expect(entryMatchesSlot(entry(), SLOT)).toBe(true);
  });

  it('rechaza otro dia', () => {
    expect(entryMatchesSlot(entry({ date: '2026-12-22' }), SLOT)).toBe(false);
  });

  it('rechaza un horario fuera de la franja (el fin es exclusivo)', () => {
    expect(entryMatchesSlot(entry({ timeFrom: '08:00', timeTo: '13:00' }), SLOT)).toBe(false);
    expect(entryMatchesSlot(entry({ timeFrom: '08:00', timeTo: '15:00' }), SLOT)).toBe(false);
    expect(entryMatchesSlot(entry({ timeFrom: '15:00', timeTo: '20:00' }), SLOT)).toBe(true);
  });

  it('si eligio profesional, solo matchea ese profesional', () => {
    expect(entryMatchesSlot(entry({ barberoId: 'b1' }), SLOT)).toBe(true);
    expect(entryMatchesSlot(entry({ barberoId: 'b2' }), SLOT)).toBe(false);
  });

  it('rechaza un servicio que dura mas que el hueco', () => {
    expect(entryMatchesSlot(entry({ serviceMinutes: 60 }), SLOT)).toBe(false);
    expect(entryMatchesSlot(entry({ serviceMinutes: 30 }), SLOT)).toBe(true);
  });
});

describe('pickCompatibleEntries', () => {
  it('filtra incompatibles y ordena por orden de llegada', () => {
    const late = entry({ id: 'late', createdAt: new Date('2026-12-20T12:00:00Z') });
    const early = entry({ id: 'early', createdAt: new Date('2026-12-20T09:00:00Z') });
    const otherBarbero = entry({ id: 'otro', barberoId: 'b9', createdAt: new Date('2026-12-20T08:00:00Z') });
    const tooLong = entry({ id: 'largo', serviceMinutes: 90, createdAt: new Date('2026-12-20T07:00:00Z') });

    expect(pickCompatibleEntries([late, otherBarbero, tooLong, early], SLOT).map((e) => e.id)).toEqual([
      'early',
      'late',
    ]);
  });
});
