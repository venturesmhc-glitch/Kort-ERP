import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  reminders: [] as Array<{ appointment: Record<string, unknown> }>,
  appointmentById: null as Record<string, unknown> | null,
  sendWhatsappText: vi.fn(),
  changeStatusByClient: vi.fn(),
  runWithTenant: vi.fn(),
}));

vi.mock('../../config/env.js', () => ({ env: { whatsappDefaultCountryCode: '54' } }));
vi.mock('../../lib/notifications/whatsappProvider.js', () => ({ sendWhatsappText: mocks.sendWhatsappText }));
vi.mock('../../lib/tenantContext.js', () => ({ runWithTenant: mocks.runWithTenant }));
vi.mock('../appointments/appointments.service.js', () => ({ changeStatusByClient: mocks.changeStatusByClient }));
vi.mock('../../lib/prisma.js', () => ({
  prismaUnscoped: {
    scheduledNotification: { findMany: async () => mocks.reminders },
    appointment: { findUnique: async () => mocks.appointmentById },
  },
}));

import { handleIncomingMessage } from './whatsapp-webhook.service.js';

const NOW = new Date('2026-12-21T12:00:00Z');
const FROM = '5491122334455';
const ID = '11111111-1111-4111-8111-111111111111';

function appointment(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    tenantId: 'tenant-A',
    status: 'PENDING',
    scheduledAt: new Date('2026-12-21T18:00:00Z'),
    client: { phone: '11 2233-4455' },
    ...overrides,
  };
}

beforeEach(() => {
  mocks.reminders = [{ appointment: appointment() }];
  mocks.appointmentById = null;
  mocks.sendWhatsappText.mockReset().mockResolvedValue(undefined);
  mocks.changeStatusByClient.mockReset().mockResolvedValue(undefined);
  mocks.runWithTenant.mockReset().mockImplementation(async (_t: string, fn: () => unknown) => fn());
});

describe('handleIncomingMessage', () => {
  it('"1" confirma el turno dentro de su tenant', async () => {
    await handleIncomingMessage({ from: FROM, text: '1' }, NOW);

    expect(mocks.runWithTenant).toHaveBeenCalledWith('tenant-A', expect.any(Function));
    expect(mocks.changeStatusByClient).toHaveBeenCalledWith(ID, 'CONFIRMED');
    expect(mocks.sendWhatsappText.mock.calls[0][0].body).toMatch(/confirmado/);
  });

  it('"2" cancela el turno (eso libera el horario y dispara la lista de espera)', async () => {
    await handleIncomingMessage({ from: FROM, text: '2' }, NOW);

    expect(mocks.changeStatusByClient).toHaveBeenCalledWith(ID, 'CANCELLED');
    expect(mocks.sendWhatsappText.mock.calls[0][0].body).toMatch(/cancelado/);
  });

  it('una respuesta que no se entiende recibe ayuda y no cambia nada', async () => {
    await handleIncomingMessage({ from: FROM, text: 'quizas' }, NOW);

    expect(mocks.changeStatusByClient).not.toHaveBeenCalled();
    expect(mocks.sendWhatsappText.mock.calls[0][0].body).toMatch(/1.*2/);
  });

  it('un numero sin recordatorios recientes se ignora por completo', async () => {
    await handleIncomingMessage({ from: '5491100000000', text: '2' }, NOW);

    expect(mocks.changeStatusByClient).not.toHaveBeenCalled();
    expect(mocks.sendWhatsappText).not.toHaveBeenCalled();
  });

  it('con dos turnos proximos para el mismo numero no adivina: pide usar los botones', async () => {
    mocks.reminders = [
      { appointment: appointment() },
      { appointment: appointment({ id: '22222222-2222-4222-8222-222222222222', tenantId: 'tenant-B' }) },
    ];

    await handleIncomingMessage({ from: FROM, text: '2' }, NOW);

    expect(mocks.changeStatusByClient).not.toHaveBeenCalled();
    expect(mocks.sendWhatsappText.mock.calls[0][0].body).toMatch(/botones/);
  });

  it('el boton identifica el turno exacto aunque haya dos', async () => {
    mocks.appointmentById = appointment({ tenantId: 'tenant-B' });

    await handleIncomingMessage({ from: FROM, payload: `CANCEL:${ID}` }, NOW);

    expect(mocks.runWithTenant).toHaveBeenCalledWith('tenant-B', expect.any(Function));
    expect(mocks.changeStatusByClient).toHaveBeenCalledWith(ID, 'CANCELLED');
  });

  it('un boton de un turno que no es del remitente se ignora', async () => {
    mocks.appointmentById = appointment({ client: { phone: '11 9999-9999' } });

    await handleIncomingMessage({ from: FROM, payload: `CANCEL:${ID}` }, NOW);

    expect(mocks.changeStatusByClient).not.toHaveBeenCalled();
    expect(mocks.sendWhatsappText).not.toHaveBeenCalled();
  });

  it('una respuesta posterior a la hora del turno no lo modifica (y avisa)', async () => {
    mocks.appointmentById = appointment({ scheduledAt: new Date('2026-12-21T11:00:00Z') });

    await handleIncomingMessage({ from: FROM, payload: `CANCEL:${ID}` }, NOW);

    expect(mocks.changeStatusByClient).not.toHaveBeenCalled();
    expect(mocks.sendWhatsappText.mock.calls[0][0].body).toMatch(/ya pasó/);
  });
});
