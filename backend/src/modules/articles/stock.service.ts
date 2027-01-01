import { prisma, type Db } from '../../lib/prisma.js';
import { getTenantId } from '../../lib/tenantContext.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { getOrganizationSettings } from '../settings/settings.service.js';
import { PurchaseOrdersService } from '../purchase-orders/purchase-orders.service.js';
import { crossedToCritical } from '../stock-alerts/stock-alerts.calc.js';

// db es opcional para poder componer esto dentro de la transaccion de otro
// modulo (ver Ventas: crea el Sale y descuenta stock atomicamente, todo junto
// o nada) sin duplicar la logica de movimiento. Sin db explicito, abre su
// propia transaccion (uso actual de Articulos/Stock).
async function applyMovement(
  articleId: string,
  type: 'IN' | 'OUT',
  quantity: number,
  reason?: string,
  db: Db = prisma
) {
  if (quantity <= 0) {
    throw new ConflictError('La cantidad debe ser mayor a 0');
  }

  const run = async (tx: Db) => {
    // La base hace la cuenta (stock = stock - n) y verifica que alcance en la
    // misma sentencia. Leer el stock y despues escribir el resultado perdia
    // unidades cuando dos ventas se cruzaban.
    const { count } = await tx.article.updateMany({
      where: { id: articleId, ...(type === 'OUT' ? { stock: { gte: quantity } } : {}) },
      data: { stock: type === 'IN' ? { increment: quantity } : { decrement: quantity } },
    });
    const updated = await tx.article.findUnique({ where: { id: articleId } });
    if (!updated) {
      throw new NotFoundError('Articulo no encontrado');
    }
    if (count === 0) {
      throw new ConflictError('Stock insuficiente para este egreso');
    }
    const nextStock = updated.stock;
    const previousStock = type === 'IN' ? nextStock - quantity : nextStock + quantity;
    await tx.stockMovement.create({
      data: { tenantId: getTenantId(), articleId, type, quantity, reason },
    });

    // Plan Integral: si el movimiento dejo el articulo bajo stockMinimo,
    // genera/actualiza el borrador de orden de compra en la misma
    // transaccion (ver PurchaseOrdersService.syncDraftForArticle) - asi la
    // deteccion es atomica con la venta/ajuste que la disparo.
    const settings = await getOrganizationSettings(tx);
    if (settings.plan === 'INTEGRAL') {
      await PurchaseOrdersService.syncDraftForArticle(articleId, tx);
      // Alerta avanzada: si el egreso hizo cruzar el articulo a stock critico,
      // se deja el evento para el aviso por email (se envia despues del commit).
      if (crossedToCritical({ stock: previousStock, stockCritico: updated.stockCritico }, nextStock)) {
        await tx.stockAlertEvent.create({
          data: { tenantId: getTenantId(), articleId, stock: nextStock },
        });
      }
    }

    return updated;
  };

  if (db !== prisma) {
    return run(db);
  }
  return prisma.$transaction((tx) => run(tx));
}

// Gancho para Ventas y para el checkout de Merch en la landing: ambos
// descuentan stock inmediatamente dentro de una transaccion junto con su
// StockMovement. No existe todavia una reserva real (stock separado que no
// descuenta hasta el retiro) - si el pedido de merch se cancela, el stock se
// repone con increaseStock (ver merch.service.ts).
export const StockService = {
  decreaseStock(articleId: string, quantity: number, reason?: string, tx?: Db) {
    return applyMovement(articleId, 'OUT', quantity, reason, tx ?? prisma);
  },
  // Varios articulos en la misma transaccion, siempre en el mismo orden: si dos
  // ventas bloquearan A-B y B-A se trabarian entre si y una fallaria.
  async decreaseStockForItems(items: { articleId: string; quantity: number }[], reason: string, tx: Db) {
    const ordered = [...items].sort((a, b) => a.articleId.localeCompare(b.articleId));
    for (const item of ordered) {
      await applyMovement(item.articleId, 'OUT', item.quantity, reason, tx);
    }
  },
  increaseStock(articleId: string, quantity: number, reason?: string, tx?: Db) {
    return applyMovement(articleId, 'IN', quantity, reason, tx ?? prisma);
  },
};
