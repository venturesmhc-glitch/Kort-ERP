import { prisma } from '../../lib/prisma.js';
import { getTenantId } from '../../lib/tenantContext.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { TreasuryService } from '../treasury/treasury.service.js';
import { businessDayEnd, businessDayStart } from '../../utils/businessTime.js';
import type { AuthUser } from '../../middleware/auth.js';
import {
  bpsToPercent,
  calculateLiquidation,
  percentToBps,
  type CommissionRates,
} from './commissions.calc.js';
import type { CloseLiquidationInput, LiquidationQuery, UpdateCommissionInput } from './commissions.schema.js';

// --- Configuracion de porcentajes (Encargado / Dev) ---

async function assertBarbero(barberoId: string) {
  const barbero = await prisma.user.findUnique({ where: { id: barberoId } });
  if (!barbero || !barbero.esBarbero) {
    throw new NotFoundError('Barbero no encontrado');
  }
  return barbero;
}

export async function getCommissionSettings() {
  const barberos = await prisma.user.findMany({
    where: { esBarbero: true, active: true },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
  const ids = barberos.map((b) => b.id);
  const [profiles, exceptions] = await Promise.all([
    prisma.commissionProfile.findMany({ where: { barberoId: { in: ids } } }),
    prisma.commissionException.findMany({
      where: { barberoId: { in: ids } },
      include: { tipoCorte: { select: { name: true } } },
    }),
  ]);

  return barberos.map((barbero) => {
    const profile = profiles.find((p) => p.barberoId === barbero.id);
    return {
      barberoId: barbero.id,
      nombre: `${barbero.firstName} ${barbero.lastName}`,
      configured: Boolean(profile),
      servicePercent: bpsToPercent(profile?.servicePercentBps ?? 0),
      productPercent: bpsToPercent(profile?.productPercentBps ?? 0),
      exceptions: exceptions
        .filter((e) => e.barberoId === barbero.id)
        .map((e) => ({ tipoCorteId: e.tipoCorteId, tipoCorteNombre: e.tipoCorte.name, percent: bpsToPercent(e.percentBps) })),
    };
  });
}

export async function updateCommissionSettings(barberoId: string, input: UpdateCommissionInput) {
  await assertBarbero(barberoId);

  // Una excepcion por servicio (la ultima gana si vienen repetidas).
  const byService = new Map(input.exceptions.map((e) => [e.tipoCorteId, e.percent]));
  const serviceIds = [...byService.keys()];
  if (serviceIds.length > 0) {
    const found = await prisma.parameterItem.findMany({
      where: { id: { in: serviceIds }, category: { key: 'tipos-corte' }, deletedAt: null },
      select: { id: true },
    });
    if (found.length !== serviceIds.length) {
      throw new NotFoundError('Alguno de los tipos de corte no existe');
    }
  }

  const tenantId = getTenantId();
  await prisma.$transaction(async (tx) => {
    await tx.commissionProfile.upsert({
      where: { barberoId },
      update: {
        servicePercentBps: percentToBps(input.servicePercent),
        productPercentBps: percentToBps(input.productPercent),
      },
      create: {
        tenantId,
        barberoId,
        servicePercentBps: percentToBps(input.servicePercent),
        productPercentBps: percentToBps(input.productPercent),
      },
    });
    await tx.commissionException.deleteMany({ where: { barberoId } });
    for (const [tipoCorteId, percent] of byService) {
      await tx.commissionException.create({
        data: { tenantId, barberoId, tipoCorteId, percentBps: percentToBps(percent) },
      });
    }
  });

  return (await getCommissionSettings()).find((s) => s.barberoId === barberoId);
}

// --- Liquidacion ---

type Db = Pick<typeof prisma, 'commissionProfile' | 'commissionException'>;

async function loadRates(db: Db, barberoIds: string[]) {
  const [profiles, exceptions] = await Promise.all([
    db.commissionProfile.findMany({ where: { barberoId: { in: barberoIds } } }),
    db.commissionException.findMany({ where: { barberoId: { in: barberoIds } } }),
  ]);
  const rates = new Map<string, CommissionRates & { configured: boolean }>();
  for (const id of barberoIds) {
    const profile = profiles.find((p) => p.barberoId === id);
    rates.set(id, {
      configured: Boolean(profile),
      servicePercentBps: profile?.servicePercentBps ?? 0,
      productPercentBps: profile?.productPercentBps ?? 0,
      exceptions: new Map(exceptions.filter((e) => e.barberoId === id).map((e) => [e.tipoCorteId, e.percentBps])),
    });
  }
  return rates;
}

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;

// Un Barbero solo ve (y exporta) lo suyo, ignore lo que pida por query.
function scopeBarbero(user: AuthUser, requested?: string): string | undefined {
  return user.role === 'BARBERO' ? user.id : requested;
}

export interface LiquidationRow {
  barberoId: string;
  barberoNombre: string;
  ratesConfigured: boolean;
  servicesCount: number;
  servicesTotal: number;
  servicesCommission: number;
  productsCount: number;
  productsTotal: number;
  productsCommission: number;
  tipsTotal: number;
  totalToPay: number;
}

// Vista de la pantalla "Liquidacion": lo PENDIENTE de liquidar por barbero en
// el periodo (cortes/ventas sin liquidationId, calculados en vivo con los
// porcentajes actuales), las liquidaciones ya CERRADAS que tocan el periodo
// (foto fija) y el cuadre contra Cortes y Caja.
export async function getLiquidationView(user: AuthUser, query: LiquidationQuery) {
  const barberoId = scopeBarbero(user, query.barberoId);
  const from = businessDayStart(query.desde);
  const to = businessDayEnd(query.hasta);

  const [cuts, sales, closed, barberos] = await Promise.all([
    prisma.cut.findMany({
      where: { cutAt: { gte: from, lte: to }, ...(barberoId ? { barberoId } : {}) },
      select: { id: true, barberoId: true, price: true, tipoCorteId: true, tipAmount: true, liquidationId: true },
    }),
    prisma.sale.findMany({
      where: {
        createdAt: { gte: from, lte: to },
        channel: 'POS',
        status: 'COMPLETED',
        sellerId: barberoId ?? { not: null },
      },
      select: { id: true, sellerId: true, totalAmount: true, liquidationId: true },
    }),
    prisma.liquidation.findMany({
      // Se solapan con el periodo pedido.
      where: { periodFrom: { lte: query.hasta }, periodTo: { gte: query.desde }, ...(barberoId ? { barberoId } : {}) },
      include: { barbero: { select: { firstName: true, lastName: true } } },
      orderBy: { paidAt: 'desc' },
    }),
    prisma.user.findMany({
      where: { esBarbero: true, ...(barberoId ? { id: barberoId } : {}) },
      select: { id: true, firstName: true, lastName: true, active: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    }),
  ]);

  const rates = await loadRates(prisma, barberos.map((b) => b.id));

  const pending: LiquidationRow[] = [];
  for (const barbero of barberos) {
    const pendingCuts = cuts.filter((c) => c.barberoId === barbero.id && !c.liquidationId);
    const pendingSales = sales.filter((s) => s.sellerId === barbero.id && !s.liquidationId);
    // Un barbero dado de baja solo aparece si todavia tiene algo por pagar.
    if (!barbero.active && pendingCuts.length === 0 && pendingSales.length === 0) continue;

    const rate = rates.get(barbero.id)!;
    const calc = calculateLiquidation(pendingCuts, pendingSales, rate);
    pending.push({
      barberoId: barbero.id,
      barberoNombre: fullName(barbero),
      ratesConfigured: rate.configured,
      servicesCount: calc.servicesCount,
      servicesTotal: calc.servicesTotal,
      servicesCommission: calc.servicesCommission,
      productsCount: calc.productsCount,
      productsTotal: calc.productsTotal,
      productsCommission: calc.productsCommission,
      tipsTotal: calc.tipsTotal,
      totalToPay: calc.totalToPay,
    });
  }

  // Cuadre: lo facturado en cortes del periodo vs. los ingresos de Caja de esos
  // mismos cortes (la propina no entra en ninguno de los dos).
  const cortesTotal = cuts.reduce((sum, c) => sum + c.price, 0);
  const caja = await prisma.treasuryEntry.aggregate({
    where: { source: 'CUT', cut: { cutAt: { gte: from, lte: to }, ...(barberoId ? { barberoId } : {}) } },
    _sum: { amount: true },
  });
  const cajaCortesTotal = caja._sum.amount ?? 0;

  return {
    desde: query.desde,
    hasta: query.hasta,
    pending,
    closed: closed.map((l) => ({
      id: l.id,
      barberoId: l.barberoId,
      barberoNombre: fullName(l.barbero),
      periodFrom: l.periodFrom,
      periodTo: l.periodTo,
      servicesCount: l.servicesCount,
      servicesTotal: l.servicesTotal,
      servicesCommission: l.servicesCommission,
      productsCount: l.productsCount,
      productsTotal: l.productsTotal,
      productsCommission: l.productsCommission,
      tipsTotal: l.tipsTotal,
      totalToPay: l.totalToPay,
      paidAt: l.paidAt,
    })),
    totals: {
      pendingToPay: pending.reduce((sum, r) => sum + r.totalToPay, 0),
    },
    reconciliation: {
      cortesCount: cuts.length,
      cortesTotal,
      cajaCortesTotal,
      matches: cortesTotal === cajaCortesTotal,
    },
  };
}

// "Marcar como pagado": cierra lo pendiente del barbero en el periodo y registra
// el egreso en Caja, todo en una transaccion. Un corte/venta con liquidationId
// ya no entra en ningun otro cierre; si dos cierres compiten por los mismos
// cortes, el segundo no logra reclamarlos y se revierte entero.
export async function closeLiquidation(input: CloseLiquidationInput, user: AuthUser) {
  const barbero = await assertBarbero(input.barberoId);
  const from = businessDayStart(input.desde);
  const to = businessDayEnd(input.hasta);

  return prisma.$transaction(async (tx) => {
    const [cuts, sales] = await Promise.all([
      tx.cut.findMany({
        where: { barberoId: barbero.id, cutAt: { gte: from, lte: to }, liquidationId: null },
        select: { id: true, price: true, tipoCorteId: true, tipAmount: true },
      }),
      tx.sale.findMany({
        where: {
          sellerId: barbero.id,
          createdAt: { gte: from, lte: to },
          channel: 'POS',
          status: 'COMPLETED',
          liquidationId: null,
        },
        select: { id: true, totalAmount: true },
      }),
    ]);
    if (cuts.length === 0 && sales.length === 0) {
      throw new ConflictError('No hay cortes ni ventas pendientes de liquidar para ese barbero en el período');
    }

    const rate = (await loadRates(tx, [barbero.id])).get(barbero.id)!;
    const calc = calculateLiquidation(cuts, sales, rate);

    const liquidation = await tx.liquidation.create({
      data: {
        tenantId: getTenantId(),
        barberoId: barbero.id,
        periodFrom: input.desde,
        periodTo: input.hasta,
        servicesCount: calc.servicesCount,
        servicesTotal: calc.servicesTotal,
        servicesCommission: calc.servicesCommission,
        productsCount: calc.productsCount,
        productsTotal: calc.productsTotal,
        productsCommission: calc.productsCommission,
        tipsTotal: calc.tipsTotal,
        totalToPay: calc.totalToPay,
        paidByUserId: user.id,
      },
    });

    // Reclamo atomico: agrupa por importe de comision (pocos valores distintos) y
    // solo toma filas todavia sin liquidar.
    async function claim(kind: 'cut' | 'sale', commissions: Map<string, number>) {
      const groups = new Map<number, string[]>();
      for (const [id, amount] of commissions) {
        groups.set(amount, [...(groups.get(amount) ?? []), id]);
      }
      let claimed = 0;
      for (const [amount, ids] of groups) {
        const data = { liquidationId: liquidation.id, commissionAmount: amount };
        const result =
          kind === 'cut'
            ? await tx.cut.updateMany({ where: { id: { in: ids }, liquidationId: null }, data })
            : await tx.sale.updateMany({ where: { id: { in: ids }, liquidationId: null }, data });
        claimed += result.count;
      }
      if (claimed !== commissions.size) {
        throw new ConflictError('Otra liquidación tomó estos cortes al mismo tiempo, volvé a intentar');
      }
    }
    await claim('cut', calc.cutCommissions);
    await claim('sale', calc.saleCommissions);

    await TreasuryService.recordExpenseFromLiquidation(tx, {
      id: liquidation.id,
      totalToPay: calc.totalToPay,
      description: `Liquidación ${fullName(barbero)} ${input.desde} a ${input.hasta}`,
    });

    return liquidation;
  });
}
