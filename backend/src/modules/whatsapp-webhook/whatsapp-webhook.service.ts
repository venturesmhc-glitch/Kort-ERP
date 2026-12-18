import { prismaUnscoped } from '../../lib/prisma.js';
import { runWithTenant } from '../../lib/tenantContext.js';
import { env } from '../../config/env.js';
import { samePhone } from '../../lib/notifications/phone.js';
import { sendWhatsappText } from '../../lib/notifications/whatsappProvider.js';
import { changeStatusByClient } from '../appointments/appointments.service.js';
import {
  HELP_MESSAGE,
  decideReply,
  interpretReply,
  pickAppointmentForPhone,
  type IncomingMessage,
} from './whatsapp-webhook.logic.js';

// Solo se consideran turnos a los que SE LE MANDO un recordatorio hace poco:
// asi un "1" suelto de cualquier numero no toca nada. Es la unica busqueda
// cross-tenant del webhook (no hay JWT ni slug; el tenant sale del turno).
const REMINDER_LOOKBACK_MS = 24 * 60 * 60 * 1000;

async function reply(to: string, body: string) {
  try {
    await sendWhatsappText({ to, body });
  } catch (error) {
    console.error('[WhatsappWebhook] No se pudo responder al cliente', error);
  }
}

async function recentlyReminded(now: Date) {
  return prismaUnscoped.scheduledNotification.findMany({
    where: {
      channel: 'WHATSAPP',
      status: 'SENT',
      sentAt: { gte: new Date(now.getTime() - REMINDER_LOOKBACK_MS) },
      appointment: { scheduledAt: { gt: now } },
    },
    include: { appointment: { include: { client: { select: { phone: true } } } } },
  });
}

async function applyDecision(
  action: 'CONFIRM' | 'CANCEL',
  target: { id: string; tenantId: string; status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED'; scheduledAt: Date },
  from: string,
  now: Date
) {
  const decision = decideReply(action, target, now);
  if (decision.change) {
    const change = decision.change;
    await runWithTenant(target.tenantId, () => changeStatusByClient(target.id, change));
  }
  await reply(from, decision.reply);
}

export async function handleIncomingMessage(message: IncomingMessage, now = new Date()): Promise<void> {
  const interpreted = interpretReply(message);
  const cc = env.whatsappDefaultCountryCode;

  // Boton del recordatorio: el payload trae el id del turno, sin ambiguedad. Se
  // contesta aunque el turno ya haya pasado (decideReply no lo modifica).
  if (interpreted.action !== 'UNKNOWN' && interpreted.appointmentId) {
    const appointment = await prismaUnscoped.appointment.findUnique({
      where: { id: interpreted.appointmentId },
      include: { client: { select: { phone: true } } },
    });
    // El turno tiene que ser de quien escribe.
    if (!appointment || !samePhone(appointment.client.phone, message.from, cc)) {
      console.log('[WhatsappWebhook] Boton de un turno que no es del remitente - ignorado');
      return;
    }
    await applyDecision(interpreted.action, appointment, message.from, now);
    return;
  }

  // Texto libre: solo cuenta si a este numero se le mando un recordatorio hace
  // poco. A cualquier otro remitente no se le contesta ni se le toca nada.
  const reminded = (await recentlyReminded(now)).filter((r) =>
    samePhone(r.appointment.client.phone, message.from, cc)
  );
  if (reminded.length === 0) {
    console.log('[WhatsappWebhook] Mensaje de un numero sin recordatorios recientes - ignorado');
    return;
  }

  if (interpreted.action === 'UNKNOWN') {
    await reply(message.from, HELP_MESSAGE);
    return;
  }

  const picked = pickAppointmentForPhone(reminded, message.from, cc, now);
  if (!picked) {
    await reply(
      message.from,
      'Tenés más de un turno próximo o no pudimos identificar el tuyo. Usá los botones del recordatorio para confirmar o cancelar.'
    );
    return;
  }
  await applyDecision(interpreted.action, picked.appointment, message.from, now);
}
