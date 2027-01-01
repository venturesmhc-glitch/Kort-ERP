import { describe, expect, it } from 'vitest';
import {
  calculateLiquidation,
  commissionAmount,
  percentToBps,
  type CommissionRates,
} from './commissions.calc.js';
import { businessDayEnd, businessDayStart } from '../../utils/businessTime.js';

const rates = (overrides: Partial<CommissionRates> = {}): CommissionRates => ({
  servicePercentBps: 5000,
  productPercentBps: 1000,
  exceptions: new Map(),
  ...overrides,
});

describe('commissionAmount / percentToBps', () => {
  it('convierte porcentajes con decimales a puntos base', () => {
    expect(percentToBps(50)).toBe(5000);
    expect(percentToBps(37.5)).toBe(3750);
    expect(percentToBps(12.345)).toBe(1235);
  });
  it('redondea al peso', () => {
    expect(commissionAmount(1000, 3750)).toBe(375);
    expect(commissionAmount(999, 3333)).toBe(333);
    expect(commissionAmount(3, 5000)).toBe(2); // 1.5 -> 2
  });
});

describe('calculateLiquidation', () => {
  it('calcula sobre el precio cobrado (ya con descuento), no sobre el de lista', () => {
    // Corte de lista $10.000 con cupon de $2.000: Cut.price = 8.000.
    const calc = calculateLiquidation(
      [{ id: 'c1', price: 8000, tipoCorteId: 't1', tipAmount: 0 }],
      [],
      rates()
    );
    expect(calc.servicesTotal).toBe(8000);
    expect(calc.servicesCommission).toBe(4000);
  });

  it('aplica la excepcion por tipo de servicio y el general al resto', () => {
    const calc = calculateLiquidation(
      [
        { id: 'c1', price: 10_000, tipoCorteId: 'barba', tipAmount: 0 },
        { id: 'c2', price: 10_000, tipoCorteId: 'corte', tipAmount: 0 },
      ],
      [],
      rates({ exceptions: new Map([['barba', 6000]]) })
    );
    expect(calc.cutCommissions.get('c1')).toBe(6000);
    expect(calc.cutCommissions.get('c2')).toBe(5000);
    expect(calc.servicesCommission).toBe(11_000);
  });

  it('la propina va 100 % al barbero y no suma a la base de la comision', () => {
    const calc = calculateLiquidation(
      [{ id: 'c1', price: 10_000, tipoCorteId: 't1', tipAmount: 1500 }],
      [],
      rates()
    );
    expect(calc.servicesCommission).toBe(5000);
    expect(calc.tipsTotal).toBe(1500);
    expect(calc.totalToPay).toBe(6500);
  });

  it('suma la comision por venta de productos del POS', () => {
    const calc = calculateLiquidation(
      [{ id: 'c1', price: 10_000, tipoCorteId: 't1', tipAmount: 0 }],
      [
        { id: 's1', totalAmount: 5000 },
        { id: 's2', totalAmount: 2500 },
      ],
      rates()
    );
    expect(calc.productsCount).toBe(2);
    expect(calc.productsTotal).toBe(7500);
    expect(calc.productsCommission).toBe(750);
    expect(calc.totalToPay).toBe(5750);
  });

  it('lo guardado por operacion suma exactamente el total (redondeo por operacion)', () => {
    const cuts = [1, 2, 3].map((n) => ({ id: `c${n}`, price: 3333, tipoCorteId: 't', tipAmount: 0 }));
    const calc = calculateLiquidation(cuts, [], rates({ servicePercentBps: 3333 }));
    const sumOfParts = [...calc.cutCommissions.values()].reduce((a, b) => a + b, 0);
    expect(sumOfParts).toBe(calc.servicesCommission);
  });

  it('sin porcentaje configurado solo se pagan las propinas', () => {
    const calc = calculateLiquidation(
      [{ id: 'c1', price: 10_000, tipoCorteId: 't', tipAmount: 800 }],
      [],
      rates({ servicePercentBps: 0, productPercentBps: 0 })
    );
    expect(calc.totalToPay).toBe(800);
  });

  it('una excepcion en 0 % se respeta (no cae al general)', () => {
    const calc = calculateLiquidation(
      [{ id: 'c1', price: 10_000, tipoCorteId: 'gratis', tipAmount: 0 }],
      [],
      rates({ exceptions: new Map([['gratis', 0]]) })
    );
    expect(calc.servicesCommission).toBe(0);
  });

  it('periodo vacio da todo en cero', () => {
    const calc = calculateLiquidation([], [], rates());
    expect(calc.totalToPay).toBe(0);
    expect(calc.servicesCount).toBe(0);
  });
});

describe('businessDay*', () => {
  it('toman el dia en hora de Argentina', () => {
    expect(businessDayStart('2026-12-21').toISOString()).toBe('2026-12-21T03:00:00.000Z');
    expect(businessDayEnd('2026-12-21').toISOString()).toBe('2026-12-22T02:59:59.999Z');
  });
});
