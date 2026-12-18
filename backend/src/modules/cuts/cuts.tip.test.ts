import { describe, expect, it } from 'vitest';
import { normalizeTip } from './cuts.tip.js';

describe('normalizeTip', () => {
  it('sin propina vale 0 y no guarda medio de pago (cortes viejos / cobros de un toque)', () => {
    expect(normalizeTip({})).toEqual({ tipAmount: 0, tipPaymentMethod: null });
    expect(normalizeTip({ tipAmount: 0, tipPaymentMethod: 'CARD' })).toEqual({ tipAmount: 0, tipPaymentMethod: null });
  });
  it('con propina y sin medio asume efectivo', () => {
    expect(normalizeTip({ tipAmount: 500 })).toEqual({ tipAmount: 500, tipPaymentMethod: 'CASH' });
  });
  it('respeta el medio de pago elegido', () => {
    expect(normalizeTip({ tipAmount: 500, tipPaymentMethod: 'TRANSFER' })).toEqual({
      tipAmount: 500,
      tipPaymentMethod: 'TRANSFER',
    });
  });
  it('un monto negativo cuenta como 0', () => {
    expect(normalizeTip({ tipAmount: -10 }).tipAmount).toBe(0);
  });
});
