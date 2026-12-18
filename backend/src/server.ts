import { app } from './app.js';
import { env } from './config/env.js';
import { startReminderScheduler } from './modules/notifications/scheduler.service.js';
import { startClientMessageScheduler } from './modules/notifications/clientMessages.service.js';
import { startWaitlistScheduler } from './modules/waitlist/waitlist.scheduler.js';
import { startStockAlertsJob } from './modules/stock-alerts/stock-alerts.job.js';

app.listen(env.port, () => {
  console.log(`Kort backend escuchando en http://localhost:${env.port}`);
});

startReminderScheduler();
startClientMessageScheduler();
startWaitlistScheduler();
startStockAlertsJob();
