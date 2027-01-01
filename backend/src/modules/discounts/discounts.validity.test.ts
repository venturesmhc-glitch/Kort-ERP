import { beforeEach, describe, expect, it, vi } from 'vitest';

const findFirst = vi.hoisted(() => vi.fn());
vi.mock('../../lib/prisma.js', () => ({ prisma: { discount: { findFirst } } }));

import { createDiscountSchema, updateDiscountSchema } from './discounts.schema.js';
import { resolveEligibleDiscount } from './discounts.service.js';

// Cupon valido del 10 al 15 de enero, tal como sale del formulario.
const cupon = createDiscountSchema.parse({
  name: 'Verano',
  type: 'PERCENTAGE',
  value: 10,
  validFrom: '2027-01-10',
  validUntil: '2027-01-15',
});

const sirve = async (horaArgentina: string) =>
  (await resolveEligibleDiscount('VERANO', new Date(`${horaArgentina}-03:00`))).ok;

describe('vigencia de los cupones', () => {
  beforeEach(() => {
    findFirst.mockResolvedValue({ ...cupon, isActive: true, maxUses: null, usesCount: 0 });
  });

  it('vale hasta el final del ultimo dia, en hora argentina', async () => {
    expect(await sirve('2027-01-14T21:30:00')).toBe(true);
    expect(await sirve('2027-01-15T23:59:00')).toBe(true);
    expect(await sirve('2027-01-16T00:00:00')).toBe(false);
  });

  it('empieza a las 00:00 del primer dia, no la noche anterior', async () => {
    expect(await sirve('2027-01-09T23:59:00')).toBe(false);
    expect(await sirve('2027-01-10T00:00:00')).toBe(true);
  });

});

describe('edicion de los limites de un cupon', () => {
  it.each(['validFrom', 'validUntil', 'maxDiscountAmount', 'minOrderAmount', 'maxUses', 'maxUsesPerUser'])(
    '%s: null lo quita',
    (campo) => {
      expect(updateDiscountSchema.parse({ [campo]: null })).toEqual({ [campo]: null });
    }
  );

  it('lo que no se manda queda como estaba', () => {
    expect(updateDiscountSchema.parse({ name: 'Otro' })).toEqual({ name: 'Otro' });
  });
});
