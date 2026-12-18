import cron from 'node-cron';
import { sendEmail } from '../../lib/notifications/emailProvider.js';
import { prisma, prismaUnscoped } from '../../lib/prisma.js';
import { runWithTenant } from '../../lib/tenantContext.js';
import { getOrganizationSettings } from '../settings/settings.service.js';
import { getAlerts, getSettings } from './stock-alerts.service.js';
import { isDigestDue, argentinaClock } from './stock-alerts.calc.js';
import { buildCriticalEmail, buildDigestEmail } from './stock-alerts.email.js';

// Un aviso de "cruzo a critico" que no se pudo enviar se reintenta en cada
// pasada; pasadas 24 h se descarta para no mandar un aviso viejo.
const EVENT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

async function encargadoEmails(): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: { role: 'ENCARGADO', active: true },
    select: { email: true },
  });
  return users.map((u) => u.email).filter(Boolean);
}

async function sendToAll(recipients: string[], mail: { subject: string; html: string }) {
  for (const to of recipients) {
    await sendEmail({ to, subject: mail.subject, html: mail.html });
  }
}

async function processCriticalEvents(businessName: string, now: Date, settings: { criticalEmailEnabled: boolean }) {
  const events = await prisma.stockAlertEvent.findMany({ where: { notifiedAt: null }, orderBy: { createdAt: 'asc' } });
  if (events.length === 0) return;

  const markDone = () =>
    prisma.stockAlertEvent.updateMany({
      where: { id: { in: events.map((e) => e.id) } },
      data: { notifiedAt: now },
    });

  const fresh = events.filter((e) => now.getTime() - e.createdAt.getTime() < EVENT_MAX_AGE_MS);
  if (!settings.criticalEmailEnabled || fresh.length === 0) {
    await markDone();
    return;
  }

  const recipients = await encargadoEmails();
  if (recipients.length === 0) {
    console.warn(`[StockAlerts] ${businessName}: no hay un Encargado activo con email para avisar`);
    await markDone();
    return;
  }

  const articles = await prisma.article.findMany({
    where: { id: { in: fresh.map((e) => e.articleId) }, active: true },
    select: { id: true, name: true, stockMinimo: true, stockCritico: true },
  });
  const items = articles.map((a) => {
    const event = fresh.find((e) => e.articleId === a.id);
    return { ...a, stock: event?.stock ?? 0, level: 'critico' as const };
  });
  if (items.length > 0) {
    await sendToAll(recipients, buildCriticalEmail(businessName, items));
  }
  await markDone();
}

async function processDigest(businessName: string, now: Date) {
  const tenantSettings = await prisma.stockAlertSettings.findFirst();
  const settings = await getSettings();
  if (!settings.dailyDigestEnabled || !isDigestDue(now, settings.dailyDigestTime, tenantSettings?.lastDigestDate ?? null)) {
    return;
  }

  const alerts = await getAlerts();
  const recipients = await encargadoEmails();
  if (alerts.total > 0 && recipients.length > 0) {
    await sendToAll(recipients, buildDigestEmail(businessName, alerts.items));
  }
  // Se marca el dia aunque no hubiera nada que avisar: un resumen por dia.
  await prisma.stockAlertSettings.updateMany({ data: { lastDigestDate: argentinaClock(now).date } });
}

// Una pasada para todos los negocios activos en Plan Integral. Un fallo en un
// negocio (ej. el proveedor de email caido) no frena a los demas.
export async function processStockAlerts(now: Date = new Date()): Promise<void> {
  const tenants = await prismaUnscoped.tenant.findMany({ where: { active: true }, select: { id: true, name: true } });
  for (const tenant of tenants) {
    try {
      await runWithTenant(tenant.id, async () => {
        const org = await getOrganizationSettings();
        if (org.plan !== 'INTEGRAL') {
          // Bajo de plan: los eventos pendientes no deben enviarse mas adelante.
          await prisma.stockAlertEvent.updateMany({ where: { notifiedAt: null }, data: { notifiedAt: now } });
          return;
        }
        const settings = await getSettings();
        await processCriticalEvents(tenant.name, now, settings);
        await processDigest(tenant.name, now);
      });
    } catch (error) {
      console.error(`[StockAlerts] Error procesando el negocio ${tenant.id}`, error);
    }
  }
}

let started = false;

export function startStockAlertsJob(): void {
  if (started) return;
  started = true;

  let running = false;
  cron.schedule('*/5 * * * *', () => {
    if (running) return;
    running = true;
    processStockAlerts()
      .catch((error) => console.error('[StockAlerts] Error en el job de alertas de stock', error))
      .finally(() => {
        running = false;
      });
  });

  console.log('[StockAlerts] Job de alertas de stock iniciado (cada 5 min)');
}
