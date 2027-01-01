import type { Discount } from '@prisma/client';
import type { Db } from '../../lib/prisma.js';
import { businessDayKey, businessDayStart } from '../../utils/businessTime.js';

export const CLIENT_REQUIRED = 'Este cupón tiene un límite por cliente: cargá el cliente para usarlo';
export const CLIENT_LIMIT_REACHED = 'Este cupón ya se usó el máximo de veces permitido por cliente';

type LimitedDiscount = Pick<Discount, 'id' | 'maxUsesPerUser'>;

// Cuenta visitas, no movimientos: el corte y el pedido de un mismo turno son un
// solo uso. Con redeemingAppointmentId (se esta cobrando ese turno) no se cuenta
// el propio turno ni las demas reservas, solo lo que ya se uso de verdad.
async function countClientUses(db: Db, discountId: string, clientId: string, redeemingAppointmentId?: string) {
  const [cuts, sales, reservations] = await Promise.all([
    db.cut.findMany({ where: { discountId, clientId }, select: { id: true, appointmentId: true } }),
    db.sale.findMany({
      where: { discountId, status: { not: 'CANCELLED' }, OR: [{ clientId }, { appointment: { clientId } }] },
      select: { id: true, appointmentId: true },
    }),
    redeemingAppointmentId
      ? []
      : db.appointment.findMany({
          // Un turno viejo que quedo sin cerrar (no vino) no retiene el cupon.
          where: {
            discountId,
            clientId,
            status: { in: ['PENDING', 'CONFIRMED'] },
            scheduledAt: { gte: businessDayStart(businessDayKey(new Date())) },
          },
          select: { id: true },
        }),
  ]);

  const visits = new Set([
    ...[...cuts, ...sales].map((use) => use.appointmentId ?? use.id),
    ...reservations.map((appointment) => appointment.id),
  ]);
  if (redeemingAppointmentId) {
    visits.delete(redeemingAppointmentId);
  }
  return visits.size;
}

/** Motivo por el que este cliente no puede usar el cupon, o null si puede. */
export async function clientLimitReason(
  db: Db,
  discount: LimitedDiscount,
  clientId: string | null | undefined,
  redeemingAppointmentId?: string
): Promise<string | null> {
  if (discount.maxUsesPerUser === null) return null;
  if (!clientId) return CLIENT_REQUIRED;
  const uses = await countClientUses(db, discount.id, clientId, redeemingAppointmentId);
  return uses >= discount.maxUsesPerUser ? CLIENT_LIMIT_REACHED : null;
}

// Igual que clientLimitReason, pero para usar el cupon: bloquea el par cupon +
// cliente hasta que termina la transaccion, asi dos cobros simultaneos no pasan
// los dos el control.
export async function lockClientLimit(
  tx: Db,
  discount: LimitedDiscount,
  clientId: string | null | undefined,
  redeemingAppointmentId?: string
): Promise<string | null> {
  if (discount.maxUsesPerUser !== null && clientId) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${discount.id + clientId}))`;
  }
  return clientLimitReason(tx, discount, clientId, redeemingAppointmentId);
}
