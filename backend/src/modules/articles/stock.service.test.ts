import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = vi.hoisted(() => ({
  article: { findUnique: vi.fn(), updateMany: vi.fn() },
  stockMovement: { create: vi.fn() },
  stockAlertEvent: { create: vi.fn() },
}));
const org = vi.hoisted(() => vi.fn());
const sync = vi.hoisted(() => vi.fn());

vi.mock('../../lib/prisma.js', () => ({ prisma: { $transaction: (fn: (t: unknown) => unknown) => fn(tx) } }));
vi.mock('../../lib/tenantContext.js', () => ({ getTenantId: () => 't1' }));
vi.mock('../settings/settings.service.js', () => ({ getOrganizationSettings: org }));
vi.mock('../purchase-orders/purchase-orders.service.js', () => ({ PurchaseOrdersService: { syncDraftForArticle: sync } }));

import { StockService } from './stock.service.js';

beforeEach(() => {
  vi.resetAllMocks();
  org.mockResolvedValue({ plan: 'INTEGRAL' });
});

// Articulo en memoria que aplica la misma sentencia condicional que la base.
function withArticle(article: { id: string; stock: number; stockCritico: number | null } | null) {
  tx.article.findUnique.mockImplementation(async () => (article ? { ...article } : null));
  tx.article.updateMany.mockImplementation(async ({ where, data }) => {
    if (!article || (where.stock && article.stock < where.stock.gte)) return { count: 0 };
    article.stock += (data.stock.increment ?? 0) - (data.stock.decrement ?? 0);
    return { count: 1 };
  });
}

describe('movimiento de stock', () => {
  it('le pide a la base que reste, sin escribir un stock calculado antes', async () => {
    withArticle({ id: 'a1', stock: 10, stockCritico: null });
    const updated = await StockService.decreaseStock('a1', 4);
    expect(tx.article.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1', stock: { gte: 4 } },
      data: { stock: { decrement: 4 } },
    });
    expect(updated.stock).toBe(6);
  });

  it('si no alcanza, rechaza y no registra el movimiento', async () => {
    withArticle({ id: 'a1', stock: 1, stockCritico: null });
    await expect(StockService.decreaseStock('a1', 2)).rejects.toThrow('Stock insuficiente');
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('un articulo inexistente da no encontrado, no stock insuficiente', async () => {
    withArticle(null);
    await expect(StockService.decreaseStock('a1', 1)).rejects.toThrow('Articulo no encontrado');
  });

  it('varios articulos se descuentan siempre en el mismo orden', async () => {
    withArticle({ id: 'x', stock: 100, stockCritico: null });
    await StockService.decreaseStockForItems(
      [{ articleId: 'b', quantity: 1 }, { articleId: 'a', quantity: 1 }],
      'Venta',
      tx as never
    );
    expect(tx.article.updateMany.mock.calls.map(([args]) => args.where.id)).toEqual(['a', 'b']);
  });
});

describe('evento de stock critico al descontar stock', () => {
  it('Integral: cruzar al critico deja el evento para el aviso por email', async () => {
    withArticle({ id: 'a1', stock: 5, stockCritico: 3 });
    await StockService.decreaseStock('a1', 2);
    expect(tx.stockAlertEvent.create).toHaveBeenCalledWith({ data: { tenantId: 't1', articleId: 'a1', stock: 3 } });
  });

  it('no repite el evento si ya estaba en critico', async () => {
    withArticle({ id: 'a1', stock: 3, stockCritico: 3 });
    await StockService.decreaseStock('a1', 1);
    expect(tx.stockAlertEvent.create).not.toHaveBeenCalled();
  });

  it('Plan Basico: no hay evento', async () => {
    org.mockResolvedValue({ plan: 'BASICO' });
    withArticle({ id: 'a1', stock: 5, stockCritico: 3 });
    await StockService.decreaseStock('a1', 4);
    expect(tx.stockAlertEvent.create).not.toHaveBeenCalled();
  });

  it('reponer stock no genera evento', async () => {
    withArticle({ id: 'a1', stock: 1, stockCritico: 3 });
    await StockService.increaseStock('a1', 10);
    expect(tx.stockAlertEvent.create).not.toHaveBeenCalled();
  });
});
