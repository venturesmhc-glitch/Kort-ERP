import { prisma } from '../../lib/prisma.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { createAppointment } from '../appointments/appointments.service.js';
import { toBusinessDateTime } from '../../utils/businessTime.js';

const OFFER_GONE = 'Este aviso ya no esta vigente';

async function findLiveOffer(token: string) {
  const entry = await prisma.waitlistEntry.findFirst({
    where: { offerToken: token },
    include: {
      tipoCorte: { select: { name: true } },
    },
  });
  if (!entry) {
    throw new NotFoundError(OFFER_GONE);
  }
  return entry;
}

// Datos que muestra la pagina del link del aviso (publica, sin sesion).
export async function getOfferDetails(token: string) {
  const entry = await findLiveOffer(token);
  const live =
    entry.status === 'NOTIFIED' &&
    entry.offerExpiresAt !== null &&
    entry.offerExpiresAt > new Date() &&
    entry.offeredScheduledAt !== null &&
    entry.offeredBarberoId !== null;

  const barbero = entry.offeredBarberoId
    ? await prisma.user.findUnique({
        where: { id: entry.offeredBarberoId },
        select: { firstName: true, lastName: true },
      })
    : null;

  return {
    status: entry.status,
    live,
    firstName: entry.firstName,
    servicio: entry.tipoCorte.name,
    barbero: barbero ? `${barbero.firstName} ${barbero.lastName}` : null,
    scheduledAt: entry.offeredScheduledAt,
    expiresAt: entry.offerExpiresAt,
  };
}

// Reserva el hueco ofrecido. Vuelve a validar la disponibilidad completa
// (createAppointment -> validateSlot + indice unico parcial en la base), asi que
// si el equipo cargo ese horario a mano o se tomo por otra via, falla con 409 y
// la persona vuelve a la lista de espera en lugar de quedar con un aviso roto.
export async function bookOffer(token: string) {
  const entry = await findLiveOffer(token);
  const now = new Date();

  if (
    entry.status !== 'NOTIFIED' ||
    !entry.offerExpiresAt ||
    entry.offerExpiresAt <= now ||
    !entry.offeredScheduledAt ||
    !entry.offeredBarberoId
  ) {
    throw new ConflictError(OFFER_GONE);
  }

  // Reclamo atomico: dos toques al mismo link (o dos pestañas) reservan una sola vez.
  const claimed = await prisma.waitlistEntry.updateMany({
    where: { id: entry.id, status: 'NOTIFIED', offerExpiresAt: { gt: now } },
    data: { status: 'BOOKED' },
  });
  if (claimed.count === 0) {
    throw new ConflictError(OFFER_GONE);
  }

  const { date, time } = toBusinessDateTime(entry.offeredScheduledAt);
  try {
    const appointment = await createAppointment(
      {
        firstName: entry.firstName,
        lastName: entry.lastName,
        phone: entry.phone,
        email: undefined,
        barberoId: entry.offeredBarberoId,
        tipoCorteId: entry.tipoCorteId,
        date,
        time,
      },
      { ignoreHold: true }
    );
    await prisma.waitlistEntry.update({ where: { id: entry.id }, data: { appointmentId: appointment.id } });
    return appointment;
  } catch (error) {
    // No se pudo reservar: la persona sigue esperando otros huecos.
    await prisma.waitlistEntry.updateMany({
      where: { id: entry.id, status: 'BOOKED', appointmentId: null },
      data: {
        status: 'WAITING',
        offerToken: null,
        notifiedAt: null,
        offerExpiresAt: null,
        offeredBarberoId: null,
        offeredScheduledAt: null,
      },
    });
    throw error;
  }
}
