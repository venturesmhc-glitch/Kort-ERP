import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { clientsRouter } from './modules/clients/clients.routes.js';
import { clientRecordsRouter } from './modules/client-records/client-records.routes.js';
import { stockAlertsRouter } from './modules/stock-alerts/stock-alerts.routes.js';
import { catalogsRouter, publicCatalogsRouter } from './modules/catalogs/catalogs.routes.js';
import { usersRouter, publicUsersRouter } from './modules/users/users.routes.js';
import {
  appointmentsRouter,
  publicAppointmentsRouter,
} from './modules/appointments/appointments.routes.js';
import { cutsRouter } from './modules/cuts/cuts.routes.js';
import { articlesRouter, publicArticlesRouter } from './modules/articles/articles.routes.js';
import { salesRouter } from './modules/sales/sales.routes.js';
import { treasuryRouter } from './modules/treasury/treasury.routes.js';
import { statsRouter } from './modules/stats/stats.routes.js';
import { merchRouter, publicMerchRouter } from './modules/merch/merch.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { suppliersRouter } from './modules/suppliers/suppliers.routes.js';
import { purchaseOrdersRouter } from './modules/purchase-orders/purchase-orders.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import {
  businessSettingsRouter,
  publicBusinessSettingsRouter,
} from './modules/business-settings/business-settings.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { discountsRouter, publicDiscountsRouter } from './modules/discounts/discounts.routes.js';
import { growthSettingsRouter } from './modules/growth-settings/growth-settings.routes.js';
import { loyaltyRouter } from './modules/loyalty/loyalty.routes.js';
import { resolveTenantFromSlug } from './middleware/resolveTenantFromSlug.js';
import { waitlistRouter, publicWaitlistRouter } from './modules/waitlist/waitlist.routes.js';
import { whatsappWebhookRouter } from './modules/whatsapp-webhook/whatsapp-webhook.routes.js';
import { commissionsRouter } from './modules/commissions/commissions.routes.js';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, (char) => (char === '*' ? char : `\\${char}`));
}

function matchesCorsOrigin(pattern: string, origin: string): boolean {
  if (!pattern.includes('*')) {
    return pattern === origin;
  }
  const regex = new RegExp(`^${escapeRegExp(pattern).replace(/\*/g, '[^.]*')}$`);
  return regex.test(origin);
}

export const app = express();

// Render (y Vercel/cualquier PaaS) pone el backend detras de un unico reverse
// proxy: sin esto, Express ve la IP interna del proxy en vez de la del
// cliente real (req.ip), lo que rompe el rate limiting por IP de
// rateLimit.ts (loginLimiter/publicWriteLimiter terminarian aplicando el
// limite a todos los usuarios por igual en vez de por atacante). "1" = confiar
// solo en el primer hop (el proxy de la plataforma), no en cualquier IP que
// un cliente declare en X-Forwarded-For.
app.set('trust proxy', 1);

// crossOriginResourcePolicy en 'cross-origin': el frontend (otro origen) carga
// las imagenes de /uploads en <img>, el default 'same-origin' de helmet las
// bloquearia.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, callback) => {
      // Sin header Origin (curl, health checks) o origen en la whitelist: permitir.
      // La whitelist admite '*' como comodin de un segmento (ej.
      // "https://kort-erp-*.vercel.app" para previews de Vercel).
      if (!origin || env.corsOrigins.some((pattern) => matchesCorsOrigin(pattern, origin))) {
        callback(null, true);
      } else {
        callback(new Error('No permitido por CORS'));
      }
    },
    // Cachea el preflight (OPTIONS) 2 hs en el navegador. El frontend es otro
    // origen y manda Authorization, asi que cada pedido hacia antes una ida y
    // vuelta extra solo para el OPTIONS (default de cors: sin cache) - con el
    // backend en Render eso duplicaba la latencia de cada toque.
    maxAge: 7200,
  }),
);
// rawBody: el webhook de WhatsApp valida la firma HMAC de Meta sobre el body
// crudo (ver modules/whatsapp-webhook), no sobre el JSON ya parseado.
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRouter);
app.use('/api/clients', clientsRouter);
app.use('/api/clients', loyaltyRouter);
app.use('/api/client-records', clientRecordsRouter);
app.use('/api/stock-alerts', stockAlertsRouter);
app.use('/api/catalogs', catalogsRouter);
app.use('/api/users', usersRouter);
app.use('/api/appointments', appointmentsRouter);
app.use('/api/cuts', cutsRouter);
app.use('/api/articles', articlesRouter);
app.use('/api/sales', salesRouter);
app.use('/api/treasury', treasuryRouter);
app.use('/api/stats', statsRouter);
app.use('/api/merch', merchRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/suppliers', suppliersRouter);
app.use('/api/purchase-orders', purchaseOrdersRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/business-settings', businessSettingsRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/discounts', discountsRouter);
app.use('/api/growth-settings', growthSettingsRouter);
app.use('/api/waitlist', waitlistRouter);
app.use('/api/webhooks/whatsapp', whatsappWebhookRouter);
app.use('/api/commissions', commissionsRouter);

// Wizard publico de turnos / tienda de merch: sin JWT, el tenant se resuelve
// por el slug en la URL (ver middleware/resolveTenantFromSlug.ts). El
// frontend publico vive bajo /t/:slug/... y arma estas URLs con ese mismo
// slug (ver frontend/src/lib/apiClient.ts).
const PUBLIC_TENANT_PREFIX = '/api/public/t/:tenantSlug';
app.use(`${PUBLIC_TENANT_PREFIX}/catalogs`, resolveTenantFromSlug, publicCatalogsRouter);
app.use(PUBLIC_TENANT_PREFIX, resolveTenantFromSlug, publicUsersRouter);
app.use(`${PUBLIC_TENANT_PREFIX}/appointments`, resolveTenantFromSlug, publicAppointmentsRouter);
app.use(`${PUBLIC_TENANT_PREFIX}/articles`, resolveTenantFromSlug, publicArticlesRouter);
app.use(`${PUBLIC_TENANT_PREFIX}/merch`, resolveTenantFromSlug, publicMerchRouter);
app.use(`${PUBLIC_TENANT_PREFIX}/business-settings`, resolveTenantFromSlug, publicBusinessSettingsRouter);
app.use(`${PUBLIC_TENANT_PREFIX}/discounts`, resolveTenantFromSlug, publicDiscountsRouter);
app.use(`${PUBLIC_TENANT_PREFIX}/waitlist`, resolveTenantFromSlug, publicWaitlistRouter);

app.use(errorHandler);
