import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  settings: { waitlistEnabled: true, waitlistOfferMinutes: 30, slotMinutes: 30 },
  waitingEntries: [] as Array<Record<string, unknown>>,
  appointmentTaken: null as unknown,
  heldEntry: null as unknown,
  claimResults: [] as number[],
  sendWhatsappTemplate: vi.fn(),
  updateMany: vi.fn(),
  findManyEntries: vi.fn(),
  runWithTenant: vi.fn(),
}));

vi.mock('../../config/env.js', () => ({
  env: {
    whatsappDefaultCountryCode: '54',
    whatsappWaitlistTemplate: 'lista_espera_horario',
    frontendUrl: 'https://kort.test',
  },
}));
vi.mock('../../lib/tenantContext.js', () => ({
  getTenantId: () => 'tenant-1',
  runWithTenant: mocks.runWithTenant,
}));
vi.mock('../../lib/notifications/whatsappProvider.js', () => ({
  sendWhatsappTemplate: mocks.sendWhatsappTemplate,
}));
vi.mock('../../lib/prisma.js', () => {
  const client = {
    appointmentSettings: { upsert: async () => mocks.settings },
    appointment: { findFirst: async () => mocks.appointmentTaken },
    user: { findUnique: async () => ({ firstName: 'Juan' }) },
    waitlistEntry: {
      findFirst: async () => mocks.heldEntry,
      findMany: mocks.findManyEntries,
      updateMany: mocks.updateMany,
    },
  };
  return {
    prisma: client,
    prismaUnscoped: {
      tenant: { findUnique: async () => ({ id: 'tenant-1', slug: 'mi-barberia' }) },
      waitlistEntry: { findMany: mocks.findManyEntries },
    },
  };
});

import { offerFreedSlot, processExpiredOffers } from './waitlist.service.js';

// 2026-12-21 15:00 hora Argentina; "mañana" respecto del reloj fijado abajo.
const SLOT = { barberoId: 'b1', scheduledAt: new Date('2026-12-21T18:00:00Z'), durationMinutes: 30 };

function waiting(id: string, createdAt: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    firstName: id,
    lastName: 'X',
    phone: '11 2233-4455',
    tipoCorteId: 't1',
    barberoId: null,
    date: '2026-12-21',
    timeFrom: '13:00',
    timeTo: '20:00',
    status: 'WAITING',
    createdAt: new Date(createdAt),
    tipoCorte: { metadata: null },
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));
  mocks.settings = { waitlistEnabled: true, waitlistOfferMinutes: 30, slotMinutes: 30 };
  mocks.appointmentTaken = null;
  mocks.heldEntry = null;
  mocks.findManyEntries.mockReset();
  mocks.updateMany.mockReset().mockResolvedValue({ count: 1 });
  mocks.sendWhatsappTemplate.mockReset().mockResolvedValue(undefined);
  mocks.runWithTenant.mockReset().mockImplementation(async (_tenant: string, fn: () => unknown) => fn());
});

describe('offerFreedSlot', () => {
  it('avisa solo al primero compatible, con un link de un solo uso y reserva por X minutos', async () => {
    mocks.findManyEntries.mockResolvedValue([
      waiting('segundo', '2026-12-20T10:00:00Z'),
      waiting('primero', '2026-12-20T09:00:00Z'),
    ]);

    await offerFreedSlot(SLOT);

    expect(mocks.sendWhatsappTemplate).toHaveBeenCalledTimes(1);
    const sent = mocks.sendWhatsappTemplate.mock.calls[0][0];
    expect(sent.to).toBe('541122334455');
    expect(sent.templateName).toBe('lista_espera_horario');
    expect(sent.bodyParams[0]).toBe('primero');
    expect(sent.bodyParams[3]).toMatch(/^https:\/\/kort\.test\/t\/mi-barberia\/espera\/[\w-]{20,}$/);

    const claim = mocks.updateMany.mock.calls[0][0];
    expect(claim.where).toEqual({ id: 'primero', status: 'WAITING' });
    expect(claim.data.status).toBe('NOTIFIED');
    expect(claim.data.offerExpiresAt).toEqual(new Date('2026-12-20T12:30:00Z'));
    expect(claim.data.offeredBarberoId).toBe('b1');
    expect(claim.data.offeredScheduledAt).toEqual(SLOT.scheduledAt);
  });

  it('no avisa a quien eligio otro profesional ni a quien necesita mas tiempo que el hueco', async () => {
    mocks.findManyEntries.mockResolvedValue([
      waiting('otro-barbero', '2026-12-20T08:00:00Z', { barberoId: 'b2' }),
      waiting('servicio-largo', '2026-12-20T08:30:00Z', { tipoCorte: { metadata: { durationMinutes: 60 } } }),
      waiting('fuera-de-franja', '2026-12-20T08:45:00Z', { timeFrom: '08:00', timeTo: '12:00' }),
      waiting('ok', '2026-12-20T11:00:00Z', { barberoId: 'b1' }),
    ]);

    await offerFreedSlot(SLOT);

    expect(mocks.sendWhatsappTemplate).toHaveBeenCalledTimes(1);
    expect(mocks.sendWhatsappTemplate.mock.calls[0][0].bodyParams[0]).toBe('ok');
  });

  it('si otro proceso ya tomo al primero (claim = 0) pasa al siguiente sin duplicar avisos', async () => {
    mocks.findManyEntries.mockResolvedValue([
      waiting('a', '2026-12-20T09:00:00Z'),
      waiting('b', '2026-12-20T10:00:00Z'),
    ]);
    mocks.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValue({ count: 1 });

    await offerFreedSlot(SLOT);

    expect(mocks.sendWhatsappTemplate).toHaveBeenCalledTimes(1);
    expect(mocks.sendWhatsappTemplate.mock.calls[0][0].bodyParams[0]).toBe('b');
  });

  it('si falla el envio devuelve a esa persona a la lista y prueba con la siguiente', async () => {
    mocks.findManyEntries.mockResolvedValue([
      waiting('a', '2026-12-20T09:00:00Z'),
      waiting('b', '2026-12-20T10:00:00Z'),
    ]);
    mocks.sendWhatsappTemplate.mockRejectedValueOnce(new Error('meta caido')).mockResolvedValue(undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await offerFreedSlot(SLOT);

    expect(mocks.sendWhatsappTemplate).toHaveBeenCalledTimes(2);
    const revert = mocks.updateMany.mock.calls.find((call) => call[0].data.status === 'WAITING');
    expect(revert?.[0].where.id).toBe('a');
  });

  it('no hace nada si la lista esta desactivada, el hueco ya se ocupo, esta reservado o ya paso', async () => {
    mocks.findManyEntries.mockResolvedValue([waiting('a', '2026-12-20T09:00:00Z')]);

    mocks.settings.waitlistEnabled = false;
    await offerFreedSlot(SLOT);

    mocks.settings.waitlistEnabled = true;
    mocks.appointmentTaken = { id: 'otro-turno' };
    await offerFreedSlot(SLOT);

    mocks.appointmentTaken = null;
    mocks.heldEntry = { id: 'ya-avisado' };
    await offerFreedSlot(SLOT);

    mocks.heldEntry = null;
    await offerFreedSlot({ ...SLOT, scheduledAt: new Date('2026-12-19T18:00:00Z') });

    expect(mocks.sendWhatsappTemplate).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
});

describe('processExpiredOffers', () => {
  it('vence al que no reservo y ofrece el mismo hueco al siguiente, dentro de SU tenant', async () => {
    const expired = {
      id: 'vencido',
      tenantId: 'tenant-1',
      offeredBarberoId: 'b1',
      offeredScheduledAt: SLOT.scheduledAt,
    };
    // 1ra llamada: avisos vencidos (prismaUnscoped); 2da: lista de espera del hueco.
    mocks.findManyEntries
      .mockResolvedValueOnce([expired])
      .mockResolvedValueOnce([waiting('siguiente', '2026-12-20T10:00:00Z')]);

    await processExpiredOffers(new Date('2026-12-20T12:31:00Z'));

    expect(mocks.runWithTenant).toHaveBeenCalledWith('tenant-1', expect.any(Function));
    expect(mocks.updateMany.mock.calls[0][0]).toEqual({
      where: { id: 'vencido', status: 'NOTIFIED' },
      data: { status: 'EXPIRED' },
    });
    expect(mocks.sendWhatsappTemplate).toHaveBeenCalledTimes(1);
    expect(mocks.sendWhatsappTemplate.mock.calls[0][0].bodyParams[0]).toBe('siguiente');
  });

  it('si el aviso ya no estaba NOTIFIED (reservo justo antes) no reofrece nada', async () => {
    mocks.findManyEntries.mockResolvedValueOnce([
      { id: 'x', tenantId: 'tenant-1', offeredBarberoId: 'b1', offeredScheduledAt: SLOT.scheduledAt },
    ]);
    mocks.updateMany.mockResolvedValueOnce({ count: 0 });

    await processExpiredOffers(new Date('2026-12-20T12:31:00Z'));

    expect(mocks.sendWhatsappTemplate).not.toHaveBeenCalled();
  });
});
