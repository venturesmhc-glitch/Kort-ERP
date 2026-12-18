import { randomBytes } from 'node:crypto';
import { prisma, prismaUnscoped } from '../../lib/prisma.js';
import { getTenantId, runWithTenant } from '../../lib/tenantContext.js';
import { env } from '../../config/env.js';
import { normalizePhone, samePhone } from '../../lib/notifications/phone.js';
import { sendWhatsappTemplate } from '../../lib/notifications/whatsappProvider.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import {
  WAITLIST_RANGES,
  pickCompatibleEntries,
  serviceDurationMinutes,
  toBusinessDateTime,
  type FreedSlot,
} from './waitlist.matching.js';
import type { CreateWaitlistEntryInput } from './waitlist.schema.js';

const MAX_ACTIVE_ENTRIES_PER_PHONE = 5;
const BUSINESS_TIMEZONE = 'America/Argentina/Buenos_Aires';

// --- Configuracion (vive en AppointmentSettings, ver schema) ---

async function getSettings() {
  const tenantId = getTenantId();
  return prisma.appointmentSettings.upsert({ where: { tenantId }, update: {}, create: { tenantId } });
}

export async function getWaitlistConfig() {
  const settings = await getSettings();
  return { enabled: settings.waitlistEnabled, offerMinutes: settings.waitlistOfferMinutes };
}

export async function updateWaitlistConfig(input: { enabled?: boolean; offerMinutes?: number }) {
  const tenantId = getTenantId();
  const data = {
    ...(input.enabled !== undefined ? { waitlistEnabled: input.enabled } : {}),
    ...(input.offerMinutes !== undefined ? { waitlistOfferMinutes: input.offerMinutes } : {}),
  };
  const settings = await prisma.appointmentSettings.upsert({
    where: { tenantId },
    update: data,
    create: { tenantId, ...data },
  });
  return { enabled: settings.waitlistEnabled, offerMinutes: settings.waitlistOfferMinutes };
}

// --- Alta desde el sitio publico ---

export async function createWaitlistEntry(input: CreateWaitlistEntryInput) {
  const settings = await getSettings();
  if (!settings.waitlistEnabled) {
    throw new ConflictError('La lista de espera no esta disponible en este momento');
  }

  const today = toBusinessDateTime(new Date()).date;
  if (input.date < today) {
    throw new ConflictError('Elegi un dia de hoy en adelante');
  }

  const tipoCorte = await prisma.parameterItem.findUnique({ where: { id: input.tipoCorteId } });
  if (!tipoCorte || tipoCorte.deletedAt || !tipoCorte.active) {
    throw new NotFoundError('Tipo de corte no encontrado');
  }

  if (input.barberoId) {
    const barbero = await prisma.user.findUnique({ where: { id: input.barberoId } });
    if (!barbero || !barbero.esBarbero || !barbero.active) {
      throw new NotFoundError('Barbero no encontrado');
    }
  }

  const range = WAITLIST_RANGES[input.franja];
  // Se guarda el telefono tal cual lo escribio la persona (igual que Client.phone,
  // asi al reservar no se duplica el cliente); se normaliza recien al enviar.
  const activeToday = await prisma.waitlistEntry.findMany({
    where: { status: { in: ['WAITING', 'NOTIFIED'] }, date: { gte: today } },
  });
  const active = activeToday.filter((entry) => samePhone(entry.phone, input.phone, env.whatsappDefaultCountryCode));
  const duplicate = active.find(
    (entry) =>
      entry.date === input.date &&
      entry.tipoCorteId === input.tipoCorteId &&
      entry.barberoId === (input.barberoId ?? null) &&
      entry.timeFrom === range.timeFrom &&
      entry.timeTo === range.timeTo
  );
  if (duplicate) {
    return duplicate;
  }
  if (active.length >= MAX_ACTIVE_ENTRIES_PER_PHONE) {
    throw new ConflictError('Ya tenes varias anotaciones en lista de espera');
  }

  return prisma.waitlistEntry.create({
    data: {
      tenantId: getTenantId(),
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      tipoCorteId: input.tipoCorteId,
      barberoId: input.barberoId ?? null,
      date: input.date,
      timeFrom: range.timeFrom,
      timeTo: range.timeTo,
    },
  });
}

// --- Panel ---

export function listWaitlistEntries() {
  return prisma.waitlistEntry.findMany({
    include: {
      tipoCorte: { select: { id: true, name: true } },
      barbero: { select: { id: true, firstName: true, lastName: true } },
    },
    orderBy: [{ date: 'desc' }, { createdAt: 'asc' }],
    take: 500,
  });
}

export async function deleteWaitlistEntry(id: string) {
  const entry = await prisma.waitlistEntry.findUnique({ where: { id } });
  if (!entry) {
    throw new NotFoundError('Anotacion no encontrada');
  }
  await prisma.waitlistEntry.delete({ where: { id } });
}

// --- Reserva temporal del hueco ofrecido ---

// Un hueco ofrecido queda reservado para quien recibio el aviso hasta
// offerExpiresAt: ni la reserva publica ni el siguiente de la lista lo toman.
export async function isSlotHeld(barberoId: string, scheduledAt: Date): Promise<boolean> {
  const held = await prisma.waitlistEntry.findFirst({
    where: {
      status: 'NOTIFIED',
      offeredBarberoId: barberoId,
      offeredScheduledAt: scheduledAt,
      offerExpiresAt: { gt: new Date() },
    },
    select: { id: true },
  });
  return held !== null;
}

// Instantes (ms) de los huecos reservados de un barbero en un rango, para
// ocultarlos de la disponibilidad publica.
export async function listHeldSlotTimes(barberoId: string, from: Date, to: Date): Promise<Set<number>> {
  const held = await prisma.waitlistEntry.findMany({
    where: {
      status: 'NOTIFIED',
      offeredBarberoId: barberoId,
      offerExpiresAt: { gt: new Date() },
      offeredScheduledAt: { gte: from, lte: to },
    },
    select: { offeredScheduledAt: true },
  });
  return new Set(held.flatMap((entry) => (entry.offeredScheduledAt ? [entry.offeredScheduledAt.getTime()] : [])));
}

// --- Oferta de un hueco liberado ---

function formatSlot(scheduledAt: Date): string {
  return scheduledAt.toLocaleString('es-AR', {
    timeZone: BUSINESS_TIMEZONE,
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildOfferLink(tenantSlug: string, token: string): string {
  return `${env.frontendUrl}/t/${tenantSlug}/espera/${token}`;
}

// Se llama cuando un turno se cancela / se reprograma / se elimina. Ofrece el
// hueco al primero de la lista de espera compatible. Best-effort: nunca debe
// tumbar la operacion que libero el horario (mismo criterio que
// NotificationService en appointments.service.ts). Requiere tenant activo.
export async function offerFreedSlot(slot: FreedSlot): Promise<void> {
  try {
    const settings = await getSettings();
    if (!settings.waitlistEnabled) return;

    const now = new Date();
    if (slot.scheduledAt <= now) return;

    const taken = await prisma.appointment.findFirst({
      where: { barberoId: slot.barberoId, scheduledAt: slot.scheduledAt, status: { not: 'CANCELLED' } },
      select: { id: true },
    });
    if (taken) return;
    if (await isSlotHeld(slot.barberoId, slot.scheduledAt)) return;

    const { date } = toBusinessDateTime(slot.scheduledAt);
    const waiting = await prisma.waitlistEntry.findMany({
      where: { status: 'WAITING', date, OR: [{ barberoId: null }, { barberoId: slot.barberoId }] },
      include: { tipoCorte: { select: { metadata: true } } },
    });

    const candidates = pickCompatibleEntries(
      waiting.map((entry) => ({
        ...entry,
        serviceMinutes: serviceDurationMinutes(entry.tipoCorte.metadata, settings.slotMinutes),
      })),
      slot
    );

    const tenant = await prismaUnscoped.tenant.findUnique({ where: { id: getTenantId() } });
    const barbero = await prisma.user.findUnique({
      where: { id: slot.barberoId },
      select: { firstName: true },
    });
    if (!tenant) return;

    for (const entry of candidates) {
      const token = randomBytes(24).toString('base64url');
      const offerExpiresAt = new Date(now.getTime() + settings.waitlistOfferMinutes * 60_000);

      // Reclamo atomico: si otro proceso ya tomo a esta persona, count = 0.
      const claimed = await prisma.waitlistEntry.updateMany({
        where: { id: entry.id, status: 'WAITING' },
        data: {
          status: 'NOTIFIED',
          offerToken: token,
          notifiedAt: now,
          offerExpiresAt,
          offeredBarberoId: slot.barberoId,
          offeredScheduledAt: slot.scheduledAt,
        },
      });
      if (claimed.count === 0) continue;

      try {
        await sendWhatsappTemplate({
          to: normalizePhone(entry.phone, env.whatsappDefaultCountryCode),
          templateName: env.whatsappWaitlistTemplate,
          bodyParams: [
            entry.firstName,
            formatSlot(slot.scheduledAt),
            barbero?.firstName ?? '',
            buildOfferLink(tenant.slug, token),
          ],
        });
        return; // Un solo aviso por hueco: el siguiente solo si este no reserva a tiempo.
      } catch (error) {
        console.error('[Waitlist] No se pudo avisar por WhatsApp, se prueba con el siguiente', error);
        await prisma.waitlistEntry.updateMany({
          where: { id: entry.id, status: 'NOTIFIED', offerToken: token },
          data: {
            status: 'WAITING',
            offerToken: null,
            notifiedAt: null,
            offerExpiresAt: null,
            offeredBarberoId: null,
            offeredScheduledAt: null,
          },
        });
      }
    }
  } catch (error) {
    console.error('[Waitlist] No se pudo ofrecer el horario liberado', error);
  }
}

// Avisos vencidos: pasa a EXPIRED a quien no reservo a tiempo y ofrece el
// mismo hueco al siguiente. Corre cross-tenant (cron), asi que entra a cada
// tenant con runWithTenant.
export async function processExpiredOffers(now = new Date()): Promise<void> {
  const expired = await prismaUnscoped.waitlistEntry.findMany({
    where: { status: 'NOTIFIED', offerExpiresAt: { lte: now } },
  });

  for (const entry of expired) {
    await runWithTenant(entry.tenantId, async () => {
      const updated = await prisma.waitlistEntry.updateMany({
        where: { id: entry.id, status: 'NOTIFIED' },
        data: { status: 'EXPIRED' },
      });
      if (updated.count === 0 || !entry.offeredBarberoId || !entry.offeredScheduledAt) return;

      const settings = await getSettings();
      await offerFreedSlot({
        barberoId: entry.offeredBarberoId,
        scheduledAt: entry.offeredScheduledAt,
        durationMinutes: settings.slotMinutes,
      });
    }).catch((error) => console.error('[Waitlist] Error procesando aviso vencido', entry.id, error));
  }
}
