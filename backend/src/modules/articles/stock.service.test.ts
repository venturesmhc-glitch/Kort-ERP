import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = vi.hoisted(() => ({
  article: { findUnique: vi.fn(), update: vi.fn() },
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
  tx.article.update.mockResolvedValue({});
});

describe('evento de stock critico al descontar stock', () => {
  it('Integral: cruzar al critico deja el evento para el aviso por email', async () => {
    tx.article.findUnique.mockResolvedValue({ id: 'a1', stock: 5, stockCritico: 3 });
    await StockService.decreaseStock('a1', 2);
    expect(tx.stockAlertEvent.create).toHaveBeenCalledWith({ data: { tenantId: 't1', articleId: 'a1', stock: 3 } });
  });

  it('no repite el evento si ya estaba en critico', async () => {
    tx.article.findUnique.mockResolvedValue({ id: 'a1', stock: 3, stockCritico: 3 });
    await StockService.decreaseStock('a1', 1);
    expect(tx.stockAlertEvent.create).not.toHaveBeenCalled();
  });

  it('Plan Basico: no hay evento', async () => {
    org.mockResolvedValue({ plan: 'BASICO' });
    tx.article.findUnique.mockResolvedValue({ id: 'a1', stock: 5, stockCritico: 3 });
    await StockService.decreaseStock('a1', 4);
    expect(tx.stockAlertEvent.create).not.toHaveBeenCalled();
  });

  it('reponer stock no genera evento', async () => {
    tx.article.findUnique.mockResolvedValue({ id: 'a1', stock: 1, stockCritico: 3 });
    await StockService.increaseStock('a1', 10);
    expect(tx.stockAlertEvent.create).not.toHaveBeenCalled();
  });
});
