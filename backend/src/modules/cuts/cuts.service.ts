import { Prisma } from '@prisma/client';
import type { PaymentMethod } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { getTenantId } from '../../lib/tenantContext.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { findOrCreateClientByPhone } from '../clients/clients.service.js';
import { TreasuryService } from '../treasury/treasury.service.js';
import { calculateCorteDiscountAmount, incrementUsesCount } from '../discounts/discounts.service.js';
import { recordClientActivity } from '../loyalty/loyalty.service.js';
import { scheduleReviewRequest } from '../notifications/clientMessages.service.js';
import type { AuthUser } from '../../middleware/auth.js';
import { businessDateTime } from '../../utils/businessTime.js';
import { toDateFilter, type DateRangeQuery } from '../../utils/dateRange.js';
import { paginationSkipTake, toPaginated } from '../../utils/pagination.js';
import type { CreateCutInput, CutHistoryQuery } from './cuts.schema.js';
import { normalizeTip, type TipInput } from './cuts.tip.js';

const CUT_INCLUDE = {
  client: true,
  barbero: { select: { id: true, firstName: true, lastName: true } },
  tipoCorte: { select: { id: true, name: true } },
} satisfies Prisma.CutInclude;

export async function createCut(input: CreateCutInput, user: AuthUser) {
  const barbero = await prisma.user.findUnique({ where: { id: input.barberoId } });
  if (!barbero || !barbero.esBarbero || !barbero.active) {
    throw new NotFoundError('Barbero no encontrado');
  }
  if (user.role === 'BARBERO' && user.id !== input.barberoId) {
    throw new ConflictError('Un barbero solo puede registrar sus propios cortes');
  }

  const tipoCorte = await prisma.parameterItem.findUnique({ where: { id: input.tipoCorteId } });
  if (!tipoCorte || tipoCorte.deletedAt || !tipoCorte.active) {
    throw new NotFoundError('Tipo de corte no encontrado');
  }

  const price = input.price ?? tipoCorte.price ?? undefined;
  if (!price || price <= 0) {
    throw new ConflictError(
      'Este tipo de corte no tiene precio configurado en Parametrizados, ingresa uno manualmente'
    );
  }

  // Sin datos de cliente = corte "al paso" (queda sin cliente asociado).
  const client =
    input.firstName && input.lastName && input.phone
      ? await findOrCreateClientByPhone({
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          email: input.email,
        })
      : null;

  const cutAt = input.cutAt ? businessDateTime(input.cutAt, '12:00') : new Date();

  try {
    const cut = await prisma.$transaction(async (tx) => {
      let finalPrice = price;
      let discountId: string | undefined;
      let discountAmount: number | undefined;
      let appointmentClientId: string | null = null;

      if (input.appointmentId) {
        const appointment = await tx.appointment.findUnique({
          where: { id: input.appointmentId },
          include: { discount: true },
        });
        if (!appointment) {
          throw new NotFoundError('Turno no encontrado');
        }
        appointmentClientId = appointment.clientId;
        if (appointment.barberoId !== input.barberoId || (client && appointment.clientId !== client.id)) {
          throw new ConflictError('El turno no pertenece a ese barbero y cliente');
        }

        // El cupon se reservo al confirmar el turno (ver
        // appointments.service.ts applyDiscountCode); aca se redime de
        // verdad, sea el mismo dia o mucho despues. No se re-chequea vigencia
        // por fecha a proposito: el cupon ya se comprometio a este turno y un
        // corte tiene que poder completarse igual si vencio en el medio -
        // solo se valida que siga activo, no borrado y con usos disponibles.
        const discount = appointment.discount;
        if (
          discount &&
          discount.isActive &&
          !discount.deletedAt &&
          (discount.maxUses === null || discount.usesCount < discount.maxUses)
        ) {
          discountAmount = calculateCorteDiscountAmount(discount, price);
          finalPrice = price - discountAmount;
          discountId = discount.id;
          await incrementUsesCount(tx, discount.id, discount.maxUses);
        }
      }

      const created = await tx.cut.create({
        data: {
          tenantId: getTenantId(),
          // Con turno vinculado y sin cliente cargado, se usa el del turno.
          clientId: client?.id ?? appointmentClientId,
          barberoId: input.barberoId,
          tipoCorteId: input.tipoCorteId,
          price: finalPrice,
          discountId,
          discountAmount,
          photoUrl: input.photoUrl,
          note: input.note || undefined,
          appointmentId: input.appointmentId,
          paymentMethod: input.paymentMethod,
          ...normalizeTip(input),
          cutAt,
        },
        include: CUT_INCLUDE,
      });

      if (input.appointmentId) {
        await tx.appointment.update({
          where: { id: input.appointmentId },
          data: { status: 'COMPLETED' },
        });
      }

      await TreasuryService.recordIncomeFromCut(tx, created);
      // Un corte sin cliente (cliente opcional) no suma puntos ni visita.
      if (created.clientId) {
        await recordClientActivity(tx, created.clientId, finalPrice, { cutId: created.id }, `Corte ${created.id}`);
      }

      return created;
    });

    await scheduleReviewRequest(cut);

    return cut;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('Ese turno ya tiene un corte registrado');
    }
    throw error;
  }
}

// Contraparte de createCut para cuando el corte surge de completar un turno
// desde la Agenda (ver appointments.service.ts updateAppointmentStatus) en vez
// de cargarlo a mano desde Cortes. A diferencia de createCut, el cliente/
// barbero/tipo de corte/cupon ya estan resueltos en el turno - no hace falta
// buscar/crear cliente por telefono ni recibir un input separado.
export async function createCutFromAppointment(
  appointmentId: string,
  paymentMethod?: PaymentMethod,
  tip: TipInput = {}
) {
  const existing = await prisma.cut.findUnique({ where: { appointmentId } });
  if (existing) {
    // Ya tiene un corte vinculado (por ejemplo, se completo antes desde
    // Cortes con "Vincular turno de hoy") - no duplicar.
    return existing;
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { discount: true, tipoCorte: true },
  });
  if (!appointment) {
    throw new NotFoundError('Turno no encontrado');
  }

  const price = appointment.tipoCorte.price;
  if (!price || price <= 0) {
    throw new ConflictError(
      'El tipo de corte de este turno no tiene precio configurado en Parametrizados, registralo manualmente desde Cortes'
    );
  }

  try {
    const cut = await prisma.$transaction(async (tx) => {
      let finalPrice = price;
      let discountId: string | undefined;
      let discountAmount: number | undefined;

      const discount = appointment.discount;
      if (
        discount &&
        discount.isActive &&
        !discount.deletedAt &&
        (discount.maxUses === null || discount.usesCount < discount.maxUses)
      ) {
        discountAmount = calculateCorteDiscountAmount(discount, price);
        finalPrice = price - discountAmount;
        discountId = discount.id;
        await incrementUsesCount(tx, discount.id, discount.maxUses);
      }

      const created = await tx.cut.create({
        data: {
          tenantId: getTenantId(),
          clientId: appointment.clientId,
          barberoId: appointment.barberoId,
          tipoCorteId: appointment.tipoCorteId,
          price: finalPrice,
          discountId,
          discountAmount,
          appointmentId: appointment.id,
          paymentMethod,
          ...normalizeTip(tip),
          cutAt: new Date(),
        },
        include: CUT_INCLUDE,
      });

      await TreasuryService.recordIncomeFromCut(tx, created);
      await recordClientActivity(tx, appointment.clientId, finalPrice, { cutId: created.id }, `Corte ${created.id}`);

      return created;
    });

    await scheduleReviewRequest(cut);

    return cut;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      // Choco con otro request concurrente que ya lo creo - no es un error real.
      const alreadyCreated = await prisma.cut.findUnique({ where: { appointmentId } });
      if (alreadyCreated) return alreadyCreated;
    }
    throw error;
  }
}

// Un barbero solo ve sus propios cortes.
function visibleCuts(user: AuthUser, range: DateRangeQuery): Prisma.CutWhereInput {
  return { barberoId: user.role === 'BARBERO' ? user.id : undefined, cutAt: toDateFilter(range) };
}

// Todos los cortes de un rango corto (Inicio, Agenda). Para recorrer el
// historial completo esta listCutHistory.
export function listCuts(user: AuthUser, range: DateRangeQuery = {}) {
  return prisma.cut.findMany({
    where: visibleCuts(user, range),
    include: CUT_INCLUDE,
    orderBy: { cutAt: 'desc' },
  });
}

// Historial paginado, del mas nuevo al mas viejo.
export async function listCutHistory(user: AuthUser, query: CutHistoryQuery) {
  const where = visibleCuts(user, query);
  const [items, total] = await Promise.all([
    prisma.cut.findMany({
      where,
      include: CUT_INCLUDE,
      orderBy: [{ cutAt: 'desc' }, { id: 'asc' }],
      ...paginationSkipTake(query),
    }),
    prisma.cut.count({ where }),
  ]);
  return toPaginated(items, total, query);
}

export async function deleteCut(id: string) {
  const cut = await prisma.cut.findUnique({ where: { id } });
  if (!cut) {
    throw new NotFoundError('Corte no encontrado');
  }
  // Ya liquidado (pagado al barbero): borrarlo dejaria la liquidacion cerrada
  // con importes que no coinciden con los cortes que la componen.
  if (cut.liquidationId) {
    throw new ConflictError('Este corte ya fue incluido en una liquidacion pagada, no se puede eliminar');
  }
  // La FK de treasury_entries.cutId es ON DELETE SET NULL: sin este paso el
  // ingreso automatico del corte queda huerfano (desvinculado pero sumando
  // igual en Tesoreria). Lo borramos junto con el corte para que no se
  // infle el total de ingresos con movimientos que ya no tienen origen.
  await prisma.$transaction([
    prisma.treasuryEntry.deleteMany({ where: { cutId: id, source: 'CUT' } }),
    prisma.cut.delete({ where: { id } }),
  ]);
}
