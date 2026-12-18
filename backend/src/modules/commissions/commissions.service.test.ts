/* eslint-disable @typescript-eslint/no-explicit-any -- mocks de Prisma: el shape lo define cada test */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  db: {} as Record<string, any>,
  recordExpense: vi.fn(),
}));

vi.mock('../../lib/tenantContext.js', () => ({ getTenantId: () => 'tenant-1' }));
vi.mock('../treasury/treasury.service.js', () => ({
  TreasuryService: { recordExpenseFromLiquidation: mocks.recordExpense },
}));
vi.mock('../../lib/prisma.js', () => ({
  get prisma() {
    return mocks.db;
  },
}));

import { closeLiquidation, getLiquidationView } from './commissions.service.js';

const ENCARGADO = { id: 'enc', role: 'ENCARGADO' as const, tenantId: 'tenant-1' };
const BARBERO_1 = { id: 'b1', role: 'BARBERO' as const, tenantId: 'tenant-1' };
const PERIOD = { desde: '2026-12-01', hasta: '2026-12-15' };

const profile = (barberoId: string, servicePercentBps = 5000, productPercentBps = 1000) => ({
  barberoId,
  servicePercentBps,
  productPercentBps,
});

function makeDb(overrides: Record<string, unknown> = {}) {
  const db: Record<string, any> = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => ({ id: where.id, firstName: 'Juan', lastName: 'Perez', esBarbero: true })),
      findMany: vi.fn(async () => [
        { id: 'b1', firstName: 'Juan', lastName: 'Perez', active: true },
        { id: 'b2', firstName: 'Ana', lastName: 'Lopez', active: true },
      ]),
    },
    cut: {
      findMany: vi.fn(async () => []),
      updateMany: vi.fn(async ({ where }: any) => ({ count: where.id.in.length })),
    },
    sale: {
      findMany: vi.fn(async () => []),
      updateMany: vi.fn(async ({ where }: any) => ({ count: where.id.in.length })),
    },
    commissionProfile: { findMany: vi.fn(async () => [profile('b1'), profile('b2', 4000)]) },
    commissionException: { findMany: vi.fn(async () => []) },
    liquidation: {
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => ({ id: 'liq-1', ...data })),
    },
    treasuryEntry: { aggregate: vi.fn(async () => ({ _sum: { amount: 0 } })) },
    ...overrides,
  };
  db.$transaction = async (fn: (tx: unknown) => unknown) => fn(db);
  return db;
}

beforeEach(() => {
  mocks.recordExpense.mockReset().mockResolvedValue(undefined);
  mocks.db = makeDb();
});

describe('getLiquidationView', () => {
  it('un BARBERO solo ve lo suyo aunque pida otro barbero', async () => {
    await getLiquidationView(BARBERO_1, { ...PERIOD, barberoId: 'b2' });

    expect(mocks.db.cut.findMany.mock.calls[0][0].where.barberoId).toBe('b1');
    expect(mocks.db.sale.findMany.mock.calls[0][0].where.sellerId).toBe('b1');
    expect(mocks.db.liquidation.findMany.mock.calls[0][0].where.barberoId).toBe('b1');
    expect(mocks.db.user.findMany.mock.calls[0][0].where.id).toBe('b1');
  });

  it('calcula lo pendiente con los porcentajes actuales y deja afuera lo ya liquidado', async () => {
    mocks.db.cut.findMany.mockResolvedValue([
      { id: 'c1', barberoId: 'b1', price: 10_000, tipoCorteId: 't', tipAmount: 1000, liquidationId: null },
      { id: 'c2', barberoId: 'b1', price: 10_000, tipoCorteId: 't', tipAmount: 0, liquidationId: 'liq-viejo' },
    ]);
    mocks.db.sale.findMany.mockResolvedValue([{ id: 's1', sellerId: 'b1', totalAmount: 2000, liquidationId: null }]);

    const view = await getLiquidationView(ENCARGADO, PERIOD);
    const row = view.pending.find((r) => r.barberoId === 'b1')!;

    expect(row.servicesCount).toBe(1);
    expect(row.servicesCommission).toBe(5000);
    expect(row.productsCommission).toBe(200);
    expect(row.tipsTotal).toBe(1000);
    expect(row.totalToPay).toBe(6200);
  });

  it('una liquidacion cerrada se devuelve tal cual se guardo: cambiar el % no la recalcula', async () => {
    mocks.db.liquidation.findMany.mockResolvedValue([
      {
        id: 'liq-1', barberoId: 'b1', barbero: { firstName: 'Juan', lastName: 'Perez' },
        periodFrom: '2026-12-01', periodTo: '2026-12-15', servicesCount: 4, servicesTotal: 40_000,
        servicesCommission: 20_000, productsCount: 0, productsTotal: 0, productsCommission: 0,
        tipsTotal: 0, totalToPay: 20_000, paidAt: new Date('2026-12-16T12:00:00Z'),
      },
    ]);
    // Hoy el barbero tiene 80 %: no debe afectar lo ya pagado.
    mocks.db.commissionProfile.findMany.mockResolvedValue([profile('b1', 8000)]);

    const view = await getLiquidationView(ENCARGADO, PERIOD);

    expect(view.closed[0].servicesCommission).toBe(20_000);
    expect(view.closed[0].totalToPay).toBe(20_000);
  });

  it('cuadra Cortes contra Caja y avisa cuando no coinciden', async () => {
    mocks.db.cut.findMany.mockResolvedValue([
      { id: 'c1', barberoId: 'b1', price: 10_000, tipoCorteId: 't', tipAmount: 0, liquidationId: null },
      { id: 'c2', barberoId: 'b2', price: 5000, tipoCorteId: 't', tipAmount: 0, liquidationId: 'x' },
    ]);
    mocks.db.treasuryEntry.aggregate.mockResolvedValue({ _sum: { amount: 15_000 } });
    expect((await getLiquidationView(ENCARGADO, PERIOD)).reconciliation).toMatchObject({
      cortesTotal: 15_000,
      cajaCortesTotal: 15_000,
      matches: true,
    });

    mocks.db.treasuryEntry.aggregate.mockResolvedValue({ _sum: { amount: 10_000 } });
    expect((await getLiquidationView(ENCARGADO, PERIOD)).reconciliation.matches).toBe(false);
  });
});

describe('closeLiquidation', () => {
  const pendingCuts = [
    { id: 'c1', price: 8000, tipoCorteId: 'corte', tipAmount: 500 },
    { id: 'c2', price: 6000, tipoCorteId: 'barba', tipAmount: 0 },
  ];

  it('guarda la foto, marca los cortes con la liquidacion y registra el egreso por el total a pagar', async () => {
    mocks.db.cut.findMany.mockResolvedValue(pendingCuts);
    mocks.db.commissionException.findMany.mockResolvedValue([{ barberoId: 'b1', tipoCorteId: 'barba', percentBps: 6000 }]);

    const liquidation = await closeLiquidation({ barberoId: 'b1', ...PERIOD }, ENCARGADO);

    // corte: 50 % de 8000 = 4000 ; barba (excepcion 60 %): 3600 ; propina 500
    expect(liquidation).toMatchObject({
      servicesCount: 2, servicesTotal: 14_000, servicesCommission: 7600, tipsTotal: 500, totalToPay: 8100,
      periodFrom: '2026-12-01', periodTo: '2026-12-15', paidByUserId: 'enc',
    });
    const updates = mocks.db.cut.updateMany.mock.calls.map((c: any) => c[0]);
    expect(updates.map((u: any) => u.data.commissionAmount).sort()).toEqual([3600, 4000]);
    expect(updates.every((u: any) => u.where.liquidationId === null && u.data.liquidationId === 'liq-1')).toBe(true);
    expect(mocks.recordExpense).toHaveBeenCalledWith(
      mocks.db,
      expect.objectContaining({ id: 'liq-1', totalToPay: 8100 })
    );
  });

  it('un corte ya liquidado no entra en otro cierre (el reclamo atomico falla y se revierte todo)', async () => {
    mocks.db.cut.findMany.mockResolvedValue(pendingCuts);
    // Otro cierre se llevo uno de los dos cortes entre la lectura y el reclamo.
    mocks.db.cut.updateMany.mockResolvedValue({ count: 0 });

    await expect(closeLiquidation({ barberoId: 'b1', ...PERIOD }, ENCARGADO)).rejects.toThrow(/otra liquidacion/i);
    expect(mocks.recordExpense).not.toHaveBeenCalled();
  });

  it('cerrar dos veces el mismo periodo: la segunda no encuentra nada pendiente', async () => {
    mocks.db.cut.findMany.mockResolvedValue([]);
    await expect(closeLiquidation({ barberoId: 'b1', ...PERIOD }, ENCARGADO)).rejects.toThrow(/no hay cortes ni ventas/i);
    expect(mocks.db.liquidation.create).not.toHaveBeenCalled();
  });

  it('solo toma cortes sin liquidar, del barbero y del periodo, y ventas POS completadas', async () => {
    mocks.db.cut.findMany.mockResolvedValue(pendingCuts);
    await closeLiquidation({ barberoId: 'b1', ...PERIOD }, ENCARGADO);

    const cutWhere = mocks.db.cut.findMany.mock.calls[0][0].where;
    expect(cutWhere).toMatchObject({ barberoId: 'b1', liquidationId: null });
    expect(cutWhere.cutAt.gte.toISOString()).toBe('2026-12-01T03:00:00.000Z');
    expect(mocks.db.sale.findMany.mock.calls[0][0].where).toMatchObject({
      sellerId: 'b1', channel: 'POS', status: 'COMPLETED', liquidationId: null,
    });
  });
});
