import { describe, expect, it } from 'vitest';
import { comparablePhone, normalizePhone, samePhone } from './phone.js';

describe('phone', () => {
  it('antepone el codigo de pais solo si falta', () => {
    expect(normalizePhone('11 2233-4455', '54')).toBe('541122334455');
    expect(normalizePhone('+54 11 2233-4455', '54')).toBe('541122334455');
  });
  it('compara moviles argentinos con y sin el 9', () => {
    expect(comparablePhone('5491122334455', '54')).toBe('541122334455');
    expect(samePhone('11 2233-4455', '5491122334455', '54')).toBe(true);
    expect(samePhone('11 2233-4455', '5491199999999', '54')).toBe(false);
  });
});
