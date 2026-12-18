import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { findMany: vi.fn() },
  article: { findMany: vi.fn() },
  stockAlertEvent: { findMany: vi.fn(), updateMany: vi.fn() },
  stockAlertSettings: { findFirst: vi.fn(), updateMany: vi.fn() },
}));
const tenants = vi.hoisted(() => ({ findMany: vi.fn() }));
const org = vi.hoisted(() => vi.fn());
const settings = vi.hoisted(() => vi.fn());
const alerts = vi.hoisted(() => vi.fn());
const send = vi.hoisted(() => vi.fn());

vi.mock('node-cron', () => ({ default: { schedule: vi.fn() } }));
vi.mock('../../lib/prisma.js', () => ({ prisma: db, prismaUnscoped: { tenant: tenants } }));
vi.mock('../../lib/tenantContext.js', () => ({ runWithTenant: (_id: string, fn: () => unknown) => fn() }));
vi.mock('../../lib/notifications/emailProvider.js', () => ({ sendEmail: send }));
vi.mock('../settings/settings.service.js', () => ({ getOrganizationSettings: org }));
vi.mock('./stock-alerts.service.js', () => ({ getSettings: settings, getAlerts: alerts }));

import { processStockAlerts } from './stock-alerts.job.js';

const NOW = new Date('2026-12-18T12:30:00Z'); // 09:30 en Argentina

beforeEach(() => {
  vi.resetAllMocks();
  tenants.findMany.mockResolvedValue([{ id: 't1', name: 'Barberia Uno' }]);
  org.mockResolvedValue({ plan: 'INTEGRAL' });
  settings.mockResolvedValue({ criticalEmailEnabled: true, dailyDigestEnabled: true, dailyDigestTime: '09:00' });
  db.stockAlertEvent.findMany.mockResolvedValue([]);
  db.stockAlertEvent.updateMany.mockResolvedValue({ count: 0 });
  db.stockAlertSettings.findFirst.mockResolvedValue({ lastDigestDate: '2026-12-18' });
  db.stockAlertSettings.updateMany.mockResolvedValue({ count: 1 });
  db.user.findMany.mockResolvedValue([{ email: 'enc@barberia.com' }]);
  db.article.findMany.mockResolvedValue([{ id: 'a1', name: 'Pomada <b>', stockMinimo: 10, stockCritico: 3 }]);
  send.mockResolvedValue(undefined);
});

describe('aviso de stock critico', () => {
  const event = { id: 'e1', articleId: 'a1', stock: 3, createdAt: new Date('2026-12-18T12:00:00Z') };

  it('manda un email al Encargado y marca el evento como avisado', async () => {
    db.stockAlertEvent.findMany.mockResolvedValue([event]);
    await processStockAlerts(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].to).toBe('enc@barberia.com');
    expect(send.mock.calls[0][0].html).toContain('Pomada &lt;b&gt;'); // escapado
    expect(db.stockAlertEvent.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { notifiedAt: NOW } })
    );
  });

  it('solo busca Encargados activos', async () => {
    db.stockAlertEvent.findMany.mockResolvedValue([event]);
    await processStockAlerts(NOW);
    expect(db.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { role: 'ENCARGADO', active: true } })
    );
  });

  it('si el envio falla el evento queda pendiente para reintentar', async () => {
    db.stockAlertEvent.findMany.mockResolvedValue([event]);
    send.mockRejectedValue(new Error('resend caido'));
    await processStockAlerts(NOW);
    expect(db.stockAlertEvent.updateMany).not.toHaveBeenCalled();
  });

  it('con el aviso desactivado no manda nada pero cierra el evento', async () => {
    db.stockAlertEvent.findMany.mockResolvedValue([event]);
    settings.mockResolvedValue({ criticalEmailEnabled: false, dailyDigestEnabled: false, dailyDigestTime: '09:00' });
    await processStockAlerts(NOW);
    expect(send).not.toHaveBeenCalled();
    expect(db.stockAlertEvent.updateMany).toHaveBeenCalled();
  });

  it('un evento de hace mas de 24 h no se envia', async () => {
    db.stockAlertEvent.findMany.mockResolvedValue([{ ...event, createdAt: new Date('2026-12-16T12:00:00Z') }]);
    await processStockAlerts(NOW);
    expect(send).not.toHaveBeenCalled();
  });

  it('Plan Basico: nada se envia y los eventos pendientes se descartan', async () => {
    org.mockResolvedValue({ plan: 'BASICO' });
    db.stockAlertEvent.findMany.mockResolvedValue([event]);
    await processStockAlerts(NOW);
    expect(send).not.toHaveBeenCalled();
    expect(settings).not.toHaveBeenCalled();
    expect(db.stockAlertEvent.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { notifiedAt: null } })
    );
  });
});

describe('resumen diario', () => {
  const items = [{ name: 'Cera', stock: 2, stockMinimo: 10, stockCritico: 3, level: 'critico', daysRemaining: 4 }];

  it('se envia una vez al dia pasada la hora configurada', async () => {
    db.stockAlertSettings.findFirst.mockResolvedValue({ lastDigestDate: '2026-12-17' });
    alerts.mockResolvedValue({ total: 1, items });
    await processStockAlerts(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].subject).toContain('Resumen de stock');
    expect(db.stockAlertSettings.updateMany).toHaveBeenCalledWith({ data: { lastDigestDate: '2026-12-18' } });
  });

  it('no se repite el mismo dia', async () => {
    alerts.mockResolvedValue({ total: 1, items });
    await processStockAlerts(NOW);
    expect(send).not.toHaveBeenCalled();
  });

  it('antes de la hora configurada no sale', async () => {
    db.stockAlertSettings.findFirst.mockResolvedValue({ lastDigestDate: null });
    settings.mockResolvedValue({ criticalEmailEnabled: true, dailyDigestEnabled: true, dailyDigestTime: '18:00' });
    await processStockAlerts(NOW);
    expect(send).not.toHaveBeenCalled();
  });

  it('sin alertas no manda mail pero marca el dia', async () => {
    db.stockAlertSettings.findFirst.mockResolvedValue({ lastDigestDate: null });
    alerts.mockResolvedValue({ total: 0, items: [] });
    await processStockAlerts(NOW);
    expect(send).not.toHaveBeenCalled();
    expect(db.stockAlertSettings.updateMany).toHaveBeenCalled();
  });

  it('un negocio que falla no frena a los demas', async () => {
    tenants.findMany.mockResolvedValue([{ id: 't1', name: 'Uno' }, { id: 't2', name: 'Dos' }]);
    org.mockRejectedValueOnce(new Error('db')).mockResolvedValue({ plan: 'BASICO' });
    await expect(processStockAlerts(NOW)).resolves.toBeUndefined();
    expect(org).toHaveBeenCalledTimes(2);
  });
});
