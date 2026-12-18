import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decideReply,
  interpretReply,
  parseIncomingMessages,
  pickAppointmentForPhone,
  verifySignature,
  type ReplyTarget,
} from './whatsapp-webhook.logic.js';

const NOW = new Date('2026-12-21T12:00:00Z');
const FUTURE = new Date('2026-12-21T18:00:00Z');
const PAST = new Date('2026-12-21T11:00:00Z');
const APPT_ID = '11111111-1111-4111-8111-111111111111';

const target = (overrides: Partial<ReplyTarget> = {}): ReplyTarget => ({
  id: APPT_ID,
  status: 'PENDING',
  scheduledAt: FUTURE,
  ...overrides,
});

describe('verifySignature', () => {
  const body = Buffer.from('{"a":1}');
  const secret = 's3cret';
  const header = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

  it('acepta una firma valida', () => {
    expect(verifySignature(body, header, secret)).toBe(true);
  });
  it('rechaza firma incorrecta, ausente o sin secret configurado', () => {
    expect(verifySignature(body, 'sha256=00', secret)).toBe(false);
    expect(verifySignature(body, undefined, secret)).toBe(false);
    expect(verifySignature(body, header, undefined)).toBe(false);
    expect(verifySignature(undefined, header, secret)).toBe(false);
  });
  it('rechaza si el body cambio', () => {
    expect(verifySignature(Buffer.from('{"a":2}'), header, secret)).toBe(false);
  });
});

describe('parseIncomingMessages', () => {
  const wrap = (messages: unknown[]) => ({ entry: [{ changes: [{ value: { messages } }] }] });

  it('lee texto, boton de plantilla y respuesta interactiva', () => {
    const parsed = parseIncomingMessages(
      wrap([
        { from: '5491122334455', type: 'text', text: { body: '1' } },
        { from: '5491122334455', type: 'button', button: { payload: `CANCEL:${APPT_ID}`, text: 'Cancelo' } },
        { from: '5491100000000', type: 'interactive', interactive: { button_reply: { id: `CONFIRM:${APPT_ID}` } } },
        { from: '5491100000000', type: 'image' },
      ])
    );
    expect(parsed).toEqual([
      { from: '5491122334455', text: '1' },
      { from: '5491122334455', payload: `CANCEL:${APPT_ID}`, text: 'Cancelo' },
      { from: '5491100000000', payload: `CONFIRM:${APPT_ID}`, text: undefined },
      { from: '5491100000000' },
    ]);
  });

  it('ignora payloads mal formados (statuses, vacios, basura)', () => {
    expect(parseIncomingMessages(null)).toEqual([]);
    expect(parseIncomingMessages({ entry: [{ changes: [{ value: { statuses: [{}] } }] }] })).toEqual([]);
    expect(parseIncomingMessages(wrap([{ type: 'text' }, 42]))).toEqual([]);
  });
});

describe('interpretReply', () => {
  it('"1" confirma y "2" cancela (tolera espacios y puntuacion)', () => {
    expect(interpretReply({ from: 'x', text: '1' }).action).toBe('CONFIRM');
    expect(interpretReply({ from: 'x', text: ' 2 ' }).action).toBe('CANCEL');
    expect(interpretReply({ from: 'x', text: '1.' }).action).toBe('CONFIRM');
  });
  it('lo que no se entiende es UNKNOWN', () => {
    for (const text of ['hola', '3', '12', 'si', '', undefined]) {
      expect(interpretReply({ from: 'x', text }).action).toBe('UNKNOWN');
    }
  });
  it('el boton trae el id del turno', () => {
    expect(interpretReply({ from: 'x', payload: `CANCEL:${APPT_ID}` })).toEqual({
      action: 'CANCEL',
      appointmentId: APPT_ID,
    });
    expect(interpretReply({ from: 'x', payload: 'CANCEL:no-es-un-id' }).action).toBe('UNKNOWN');
  });
});

describe('decideReply', () => {
  it('confirmar un turno pendiente lo pasa a CONFIRMED', () => {
    expect(decideReply('CONFIRM', target(), NOW).change).toBe('CONFIRMED');
  });
  it('cancelar un turno pendiente o confirmado lo pasa a CANCELLED', () => {
    expect(decideReply('CANCEL', target(), NOW).change).toBe('CANCELLED');
    expect(decideReply('CANCEL', target({ status: 'CONFIRMED' }), NOW).change).toBe('CANCELLED');
  });
  it('una respuesta posterior a la hora del turno no lo modifica', () => {
    expect(decideReply('CANCEL', target({ scheduledAt: PAST }), NOW).change).toBeNull();
    expect(decideReply('CONFIRM', target({ scheduledAt: NOW }), NOW).change).toBeNull();
  });
  it('no toca turnos ya cancelados, atendidos o ya confirmados', () => {
    expect(decideReply('CONFIRM', target({ status: 'CANCELLED' }), NOW).change).toBeNull();
    expect(decideReply('CANCEL', target({ status: 'CANCELLED' }), NOW).change).toBeNull();
    expect(decideReply('CANCEL', target({ status: 'COMPLETED' }), NOW).change).toBeNull();
    expect(decideReply('CONFIRM', target({ status: 'CONFIRMED' }), NOW).change).toBeNull();
  });
});

describe('pickAppointmentForPhone', () => {
  const candidate = (id: string, phone: string, extra: Partial<ReplyTarget> = {}) => ({
    appointment: { ...target({ id, ...extra }), client: { phone } },
  });

  it('elige el unico turno proximo del telefono (con o sin el 9 movil)', () => {
    const picked = pickAppointmentForPhone([candidate('a', '11 2233-4455')], '5491122334455', '54', NOW);
    expect(picked?.appointment.id).toBe('a');
  });
  it('no adivina si hay dos turnos proximos para el mismo telefono', () => {
    const list = [candidate('a', '1122334455'), candidate('b', '1122334455')];
    expect(pickAppointmentForPhone(list, '5491122334455', '54', NOW)).toBeNull();
  });
  it('ignora turnos de otros telefonos, pasados o no activos', () => {
    const list = [
      candidate('otro', '1199999999'),
      candidate('pasado', '1122334455', { scheduledAt: PAST }),
      candidate('cancelado', '1122334455', { status: 'CANCELLED' }),
    ];
    expect(pickAppointmentForPhone(list, '5491122334455', '54', NOW)).toBeNull();
  });
});
