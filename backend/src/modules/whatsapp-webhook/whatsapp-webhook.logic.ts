import { createHmac, timingSafeEqual } from 'node:crypto';
import { samePhone } from '../../lib/notifications/phone.js';

// Logica pura del webhook de WhatsApp (sin red ni base): firma, parseo del
// payload de Meta, interpretacion de la respuesta y reglas de que se puede
// cambiar. Separada del service para testearla sin Prisma.

// Meta firma el body crudo con el App Secret: "sha256=<hmac hex>".
export function verifySignature(rawBody: Buffer | undefined, header: string | undefined, secret: string | undefined): boolean {
  if (!rawBody || !header || !secret) return false;
  const expected = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface IncomingMessage {
  /** Numero del cliente, E.164 sin '+'. */
  from: string;
  /** Texto libre escrito por el cliente. */
  text?: string;
  /** Payload del boton de respuesta rapida ("CONFIRM:<id>" / "CANCEL:<id>"). */
  payload?: string;
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null;

export function parseIncomingMessages(body: unknown): IncomingMessage[] {
  const messages: IncomingMessage[] = [];
  const entries = asObject(body)?.entry;
  if (!Array.isArray(entries)) return messages;

  for (const entry of entries) {
    const changes = asObject(entry)?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const raw = asObject(asObject(change)?.value)?.messages;
      if (!Array.isArray(raw)) continue;
      for (const item of raw) {
        const message = asObject(item);
        const from = message?.from;
        if (!message || typeof from !== 'string') continue;

        const type = message.type;
        if (type === 'text') {
          const text = asObject(message.text)?.body;
          messages.push({ from, text: typeof text === 'string' ? text : undefined });
        } else if (type === 'button') {
          // Boton de respuesta rapida de una plantilla.
          const button = asObject(message.button);
          messages.push({
            from,
            payload: typeof button?.payload === 'string' ? button.payload : undefined,
            text: typeof button?.text === 'string' ? button.text : undefined,
          });
        } else if (type === 'interactive') {
          const reply = asObject(asObject(message.interactive)?.button_reply);
          messages.push({
            from,
            payload: typeof reply?.id === 'string' ? reply.id : undefined,
            text: typeof reply?.title === 'string' ? reply.title : undefined,
          });
        } else {
          messages.push({ from }); // imagen, audio, etc.: no se entiende
        }
      }
    }
  }
  return messages;
}

export type ReplyAction = 'CONFIRM' | 'CANCEL' | 'UNKNOWN';

export interface InterpretedReply {
  action: ReplyAction;
  /** Solo si vino de un boton: el turno exacto. */
  appointmentId?: string;
}

const PAYLOAD_PATTERN = /^(CONFIRM|CANCEL):([0-9a-f-]{36})$/i;

export function interpretReply(message: IncomingMessage): InterpretedReply {
  if (message.payload) {
    const match = PAYLOAD_PATTERN.exec(message.payload.trim());
    if (match) {
      return { action: match[1].toUpperCase() as ReplyAction, appointmentId: match[2] };
    }
  }
  // Solo "1" y "2" (tolerando espacios y puntuacion suelta: "1.", " 2 ").
  const text = (message.text ?? '').trim().replace(/[.!\s]+$/g, '');
  if (text === '1') return { action: 'CONFIRM' };
  if (text === '2') return { action: 'CANCEL' };
  return { action: 'UNKNOWN' };
}

export interface ReplyTarget {
  id: string;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED';
  scheduledAt: Date;
}

export interface Decision {
  /** Estado al que hay que pasar el turno, o null si no se cambia nada. */
  change: 'CONFIRMED' | 'CANCELLED' | null;
  reply: string;
}

export const HELP_MESSAGE = 'No entendimos tu respuesta. Respondé 1 para confirmar tu turno o 2 para cancelarlo.';

// Que hacer con una respuesta valida (1/2 o boton) sobre un turno concreto.
export function decideReply(action: 'CONFIRM' | 'CANCEL', appointment: ReplyTarget, now: Date): Decision {
  // Una respuesta tardia no toca el turno: ya paso (o esta pasando).
  if (appointment.scheduledAt <= now) {
    return { change: null, reply: 'Ese turno ya pasó, así que no se modificó. Podés reservar uno nuevo desde nuestra web.' };
  }
  if (appointment.status === 'COMPLETED') {
    return { change: null, reply: 'Ese turno ya fue atendido, no se modificó.' };
  }
  if (appointment.status === 'CANCELLED') {
    return {
      change: null,
      reply:
        action === 'CONFIRM'
          ? 'Ese turno ya estaba cancelado, no se puede confirmar. Podés reservar uno nuevo desde nuestra web.'
          : 'Ese turno ya estaba cancelado.',
    };
  }
  if (action === 'CONFIRM') {
    return appointment.status === 'CONFIRMED'
      ? { change: null, reply: 'Tu turno ya estaba confirmado. ¡Te esperamos!' }
      : { change: 'CONFIRMED', reply: '¡Listo, tu turno quedó confirmado! Te esperamos.' };
  }
  return { change: 'CANCELLED', reply: 'Tu turno quedó cancelado. Si querés, reservá uno nuevo desde nuestra web.' };
}

export interface ReminderCandidate {
  appointment: ReplyTarget & { client: { phone: string } };
}

// Respuesta de texto ("1"/"2"): solo actua si, entre los turnos recordados
// hace poco, hay UNO solo proximo para ese telefono. Con 0 o 2+ (ej. el mismo
// numero tiene turnos en dos barberias) no se adivina: se pide usar los botones.
export function pickAppointmentForPhone<T extends ReminderCandidate>(
  candidates: T[],
  from: string,
  defaultCountryCode: string,
  now: Date
): T | null {
  const matching = candidates.filter(
    (candidate) =>
      candidate.appointment.scheduledAt > now &&
      (candidate.appointment.status === 'PENDING' || candidate.appointment.status === 'CONFIRMED') &&
      samePhone(candidate.appointment.client.phone, from, defaultCountryCode)
  );
  const unique = new Set(matching.map((candidate) => candidate.appointment.id));
  return unique.size === 1 ? matching[0] : null;
}
