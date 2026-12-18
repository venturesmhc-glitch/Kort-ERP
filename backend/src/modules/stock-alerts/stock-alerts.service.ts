import { prisma } from '../../lib/prisma.js';
import { getTenantId } from '../../lib/tenantContext.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { listLowStock } from '../articles/articles.service.js';
import { syncDraftForArticle } from '../purchase-orders/purchase-orders.service.js';
import {
  CONSUMPTION_WINDOW_DAYS,
  dailyAverage,
  estimateDaysRemaining,
  stockLevel,
} from './stock-alerts.calc.js';
import type { UpdateStockAlertSettingsInput } from './stock-alerts.schema.js';

export async function getSettings() {
  const tenantId = getTenantId();
  const row = await prisma.stockAlertSettings.upsert({ where: { tenantId }, create: { tenantId }, update: {} });
  return {
    criticalEmailEnabled: row.criticalEmailEnabled,
    dailyDigestEnabled: row.dailyDigestEnabled,
    dailyDigestTime: row.dailyDigestTime,
  };
}

export async function updateSettings(input: UpdateStockAlertSettingsInput) {
  const tenantId = getTenantId();
  await prisma.stockAlertSettings.upsert({ where: { tenantId }, create: { tenantId, ...input }, update: input });
  return getSettings();
}

// Egresos (ventas y consumos) de los ultimos 30 dias por articulo.
export async function outLast30Days(articleIds?: string[]): Promise<Map<string, number>> {
  const since = new Date(Date.now() - CONSUMPTION_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const rows = await prisma.stockMovement.groupBy({
    by: ['articleId'],
    where: { type: 'OUT', createdAt: { gte: since }, ...(articleIds ? { articleId: { in: articleIds } } : {}) },
    _sum: { quantity: true },
  });
  return new Map(rows.map((r) => [r.articleId, r._sum.quantity ?? 0]));
}

// Centro de alertas: articulos en minimo o critico (criticos primero), con dias
// de stock restante y acceso a la orden de compra.
export async function getAlerts() {
  const articles = await listLowStock();
  const ids = articles.map((a) => a.id);
  const [out, drafts, suppliers] = await Promise.all([
    outLast30Days(ids),
    prisma.ordenCompraItem.findMany({
      where: { articleId: { in: ids }, orden: { estado: 'BORRADOR' } },
      select: { articleId: true, ordenId: true },
    }),
    prisma.proveedorProducto.findMany({
      where: { articleId: { in: ids }, proveedor: { active: true } },
      orderBy: [{ esPreferido: 'desc' }, { precioCosto: 'asc' }],
      select: { articleId: true, proveedor: { select: { nombre: true } } },
    }),
  ]);
  const draftByArticle = new Map(drafts.map((d) => [d.articleId, d.ordenId]));
  const supplierByArticle = new Map<string, string>();
  for (const s of suppliers) {
    if (!supplierByArticle.has(s.articleId)) supplierByArticle.set(s.articleId, s.proveedor.nombre);
  }

  const items = articles.map((article) => {
    const consumed = out.get(article.id) ?? 0;
    return {
      id: article.id,
      name: article.name,
      stock: article.stock,
      stockMinimo: article.stockMinimo,
      stockCritico: article.stockCritico,
      level: stockLevel(article) ?? 'bajo',
      daysRemaining: estimateDaysRemaining(article.stock, consumed),
      dailyAverage: dailyAverage(consumed),
      supplierName: supplierByArticle.get(article.id) ?? null,
      draftOrderId: draftByArticle.get(article.id) ?? null,
    };
  });

  return {
    critical: items.filter((i) => i.level === 'critico').length,
    low: items.filter((i) => i.level === 'bajo').length,
    total: items.length,
    items,
  };
}

// Dias de stock restante de TODOS los articulos activos (columna en Articulos).
export async function getForecast() {
  const articles = await prisma.article.findMany({ where: { active: true }, select: { id: true, stock: true } });
  const out = await outLast30Days();
  return articles.map((a) => {
    const consumed = out.get(a.id) ?? 0;
    return { articleId: a.id, daysRemaining: estimateDaysRemaining(a.stock, consumed), dailyAverage: dailyAverage(consumed) };
  });
}

// "Crear orden de compra" desde la alerta: arma (o actualiza) el borrador del
// proveedor preferido con la cantidad que repone hasta el minimo.
export async function createDraftOrder(articleId: string) {
  const article = await prisma.article.findUnique({ where: { id: articleId } });
  if (!article) throw new NotFoundError('Articulo no encontrado');
  if (stockLevel(article) === null) {
    throw new ConflictError('El articulo no esta en minimo ni en critico');
  }
  const link = await prisma.proveedorProducto.findFirst({
    where: { articleId, proveedor: { active: true } },
    select: { id: true },
  });
  if (!link) {
    throw new ConflictError('El articulo no tiene proveedor cargado: asignale uno en Proveedores para poder crear la orden');
  }
  await prisma.$transaction((tx) => syncDraftForArticle(articleId, tx));
  const item = await prisma.ordenCompraItem.findFirst({
    where: { articleId, orden: { estado: 'BORRADOR' } },
    select: { ordenId: true },
  });
  return { orderId: item?.ordenId ?? null };
}
