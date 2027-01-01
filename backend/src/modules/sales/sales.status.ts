import type { SaleStatus } from '@prisma/client';

// Ventas que ya se cobraron: las de mostrador y los pedidos entregados. Un
// pedido pendiente de retiro o cancelado todavia no es (o nunca fue) plata en caja.
export const CHARGED_SALE_STATUSES: SaleStatus[] = ['COMPLETED', 'DELIVERED'];
