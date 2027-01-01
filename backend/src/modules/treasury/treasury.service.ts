import { Prisma } from '@prisma/client';
import { prisma, type Db } from '../../lib/prisma.js';
import { getTenantId } from '../../lib/tenantContext.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { businessDayFilter, businessDayKey, businessDayStart, reportRange } from '../../utils/businessTime.js';
import { paginationSkipTake, toPaginated } from '../../utils/pagination.js';
import type { AuthUser } from '../../middleware/auth.js';
import type {
  CreateTreasuryEntryInput,
  ListTreasuryEntriesQuery,
  TreasuryHistoryQuery,
  TreasurySummaryQuery,
} from './treasury.schema.js';

const ENTRY_INCLUDE = {
  category: { select: { id: true, name: true } },
  cut: { select: { id: true } },
  sale: { select: { id: true } },
} satisfies Prisma.TreasuryEntryInclude;

async function assertCategoryMatchesType(categoryId: string, type: 'INCOME' | 'EXPENSE') {
  const category = await prisma.parameterItem.findUnique({
    where: { id: categoryId },
    include: { category: true },
  });
  if (!category || category.deletedAt || !category.active) {
    throw new NotFoundError('Categoría no encontrada');
  }

  const expectedKey = type === 'INCOME' ? 'categorias-ingresos' : 'categorias-costos';
  if (category.category.key !== expectedKey) {
    throw new ConflictError(
      type === 'INCOME'
        ? 'La categoría debe pertenecer a Categorías de ingresos'
        : 'La categoría debe pertenecer a Categorías de costos'
    );
  }
}

export async function createEntry(input: CreateTreasuryEntryInput, user: AuthUser) {
  await assertCategoryMatchesType(input.categoryId, input.type);

  return prisma.treasuryEntry.create({
    data: {
      tenantId: getTenantId(),
      type: input.type,
      expenseKind: input.type === 'EXPENSE' ? input.expenseKind : null,
      categoryId: input.categoryId,
      amount: input.amount,
      description: input.description,
      entryDate: businessDayStart(input.entryDate),
      source: 'MANUAL',
      createdByUserId: user.id,
    },
    include: ENTRY_INCLUDE,
  });
}

function entriesWhere(filters: ListTreasuryEntriesQuery): Prisma.TreasuryEntryWhereInput {
  return {
    type: filters.type,
    expenseKind: filters.expenseKind,
    categoryId: filters.categoryId,
    source: filters.source,
    entryDate: businessDayFilter(filters.dateFrom, filters.dateTo),
  };
}

// Todos los movimientos de un periodo corto (Inicio). Para recorrer el
// historial esta listEntryHistory.
export function listEntries(filters: ListTreasuryEntriesQuery) {
  return prisma.treasuryEntry.findMany({
    where: entriesWhere(filters),
    include: ENTRY_INCLUDE,
    orderBy: { entryDate: 'desc' },
  });
}

// Historial paginado, del mas nuevo al mas viejo.
export async function listEntryHistory(query: TreasuryHistoryQuery) {
  const where = entriesWhere(query);
  const [items, total] = await Promise.all([
    prisma.treasuryEntry.findMany({
      where,
      include: ENTRY_INCLUDE,
      orderBy: [{ entryDate: 'desc' }, { id: 'asc' }],
      ...paginationSkipTake(query),
    }),
    prisma.treasuryEntry.count({ where }),
  ]);
  return toPaginated(items, total, query);
}

export async function deleteEntry(id: string) {
  const entry = await prisma.treasuryEntry.findUnique({ where: { id } });
  if (!entry) {
    throw new NotFoundError('Movimiento no encontrado');
  }
  if (entry.source !== 'MANUAL') {
    throw new ConflictError('No se puede eliminar un movimiento generado automáticamente');
  }
  await prisma.treasuryEntry.delete({ where: { id } });
}

/**
 * Punto de equilibrio aproximado: no separamos precio/costo a nivel
 * articulo/corte, asi que el margen de contribucion se estima con el ratio de
 * costos variables sobre ingresos del propio periodo (asume que el costo
 * variable escala con el ingreso, no es un margen real por producto). Si el
 * margen da <= 0 no hay ingreso objetivo finito - se devuelve null y la UI se
 * apoya solo en la serie de cruce acumulado.
 */
export async function getSummary(query: TreasurySummaryQuery) {
  const { from, to } = reportRange(query);

  const entries = await prisma.treasuryEntry.findMany({
    where: { entryDate: { gte: from, lte: to } },
    include: { category: { select: { id: true, name: true } } },
    orderBy: { entryDate: 'asc' },
  });

  let income = 0;
  let fixedCosts = 0;
  let variableCosts = 0;
  const byCategory = new Map<string, { categoryId: string; categoryName: string; type: string; total: number }>();
  const dailyIncome = new Map<string, number>();
  const dailyCosts = new Map<string, number>();

  for (const entry of entries) {
    const key = `${entry.type}-${entry.categoryId}`;
    const bucket = byCategory.get(key) ?? {
      categoryId: entry.categoryId,
      categoryName: entry.category.name,
      type: entry.type,
      total: 0,
    };
    bucket.total += entry.amount;
    byCategory.set(key, bucket);

    const day = businessDayKey(entry.entryDate);
    if (entry.type === 'INCOME') {
      income += entry.amount;
      dailyIncome.set(day, (dailyIncome.get(day) ?? 0) + entry.amount);
    } else {
      if (entry.expenseKind === 'FIXED') {
        fixedCosts += entry.amount;
      } else {
        variableCosts += entry.amount;
      }
      dailyCosts.set(day, (dailyCosts.get(day) ?? 0) + entry.amount);
    }
  }

  const totalCosts = fixedCosts + variableCosts;
  const contributionMarginRatio = income > 0 ? 1 - variableCosts / income : null;
  const breakevenRevenue =
    contributionMarginRatio !== null && contributionMarginRatio > 0
      ? fixedCosts / contributionMarginRatio
      : null;

  const days = [...new Set([...dailyIncome.keys(), ...dailyCosts.keys()])].sort();
  let cumulativeIncome = 0;
  let cumulativeCosts = 0;
  let reachedAt: string | null = null;
  const series = days.map((day) => {
    cumulativeIncome += dailyIncome.get(day) ?? 0;
    cumulativeCosts += dailyCosts.get(day) ?? 0;
    if (reachedAt === null && cumulativeIncome >= cumulativeCosts && cumulativeCosts > 0) {
      reachedAt = day;
    }
    return { date: day, cumulativeIncome, cumulativeCosts };
  });

  return {
    from: businessDayKey(from),
    to: businessDayKey(to),
    totals: {
      income,
      fixedCosts,
      variableCosts,
      totalCosts,
      result: income - totalCosts,
    },
    breakeven: {
      contributionMarginRatio,
      breakevenRevenue,
      reachedAt,
    },
    categoryBreakdown: [...byCategory.values()],
    series,
  };
}

type TxClient = Db;

async function recordIncome(
  tx: TxClient,
  type: { name: string; description: string },
  amount: number,
  source: 'CUT' | 'SALE',
  linkId: { cutId?: string; saleId?: string }
): Promise<void> {
  const category = await tx.parameterItem.findFirst({
    where: { category: { key: 'categorias-ingresos' }, name: type.name, deletedAt: null },
  });
  if (!category) {
    throw new ConflictError(
      `No se encontró la categoría de ingresos "${type.name}" en Parametrizados. Cargala en ` +
        `Parametrizados antes de registrar este ${source === 'CUT' ? 'corte' : 'pedido/venta'}.`
    );
  }

  await tx.treasuryEntry.create({
    data: {
      tenantId: getTenantId(),
      type: 'INCOME',
      categoryId: category.id,
      amount,
      description: type.description,
      entryDate: new Date(),
      source,
      ...linkId,
    },
  });
}

// Ganchos que Cortes/Ventas/Merch invocan dentro de su propia transaccion
// (ver cuts.service.ts, sales.service.ts, merch.service.ts): si falta la
// categoria de ingresos en Parametrizados, tx.create tira y la transaccion
// completa (corte/venta + movimiento de tesoreria) se revierte junta - ya no
// puede quedar un corte/venta guardado sin su movimiento asociado (antes era
// un warning best-effort post-commit, ver auditoria 2026-08-19 #2.2).
const COMMISSION_CATEGORY_NAME = 'Comisiones y propinas';

// Egreso de una liquidacion de comisiones marcada como pagada. Busca (o crea, si el
// negocio es anterior a este modulo) la categoria de costos "Comisiones y
// propinas". Va dentro de la transaccion del cierre: si falla, la liquidacion
// no queda cerrada sin su egreso.
async function recordExpenseFromLiquidation(
  tx: TxClient,
  liquidation: { id: string; totalToPay: number; description: string }
): Promise<void> {
  if (liquidation.totalToPay <= 0) return;

  const parent = await tx.parameterCategory.findFirst({ where: { key: 'categorias-costos', deletedAt: null } });
  if (!parent) {
    throw new ConflictError('No se encontró el catálogo "Categorías de costos" en Parametrizados.');
  }
  let category = await tx.parameterItem.findFirst({
    where: { categoryId: parent.id, name: COMMISSION_CATEGORY_NAME },
  });
  if (!category) {
    category = await tx.parameterItem.create({
      data: {
        tenantId: getTenantId(),
        categoryId: parent.id,
        name: COMMISSION_CATEGORY_NAME,
        description: 'Costo variable',
      },
    });
  } else if (category.deletedAt || !category.active) {
    category = await tx.parameterItem.update({
      where: { id: category.id },
      data: { deletedAt: null, active: true },
    });
  }

  await tx.treasuryEntry.create({
    data: {
      tenantId: getTenantId(),
      type: 'EXPENSE',
      expenseKind: 'VARIABLE',
      categoryId: category.id,
      amount: liquidation.totalToPay,
      description: liquidation.description,
      entryDate: new Date(),
      source: 'COMMISSION',
      liquidationId: liquidation.id,
    },
  });
}

export const TreasuryService = {
  recordExpenseFromLiquidation,
  recordIncomeFromCut(tx: TxClient, cut: { id: string; price: number }) {
    return recordIncome(
      tx,
      { name: 'Cortes', description: `Ingreso por corte ${cut.id}` },
      cut.price,
      'CUT',
      { cutId: cut.id }
    );
  },
  recordIncomeFromSale(tx: TxClient, sale: { id: string; totalAmount: number }) {
    return recordIncome(
      tx,
      { name: 'Ventas merchandising', description: `Ingreso por venta ${sale.id}` },
      sale.totalAmount,
      'SALE',
      { saleId: sale.id }
    );
  },
};
