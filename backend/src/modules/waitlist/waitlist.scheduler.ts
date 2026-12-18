import cron from 'node-cron';
import { processExpiredOffers } from './waitlist.service.js';

let started = false;

// Cada minuto: los avisos de lista de espera duran minutos (default 30), asi
// que con el cron de 5 min de los recordatorios el "pasa al siguiente"
// llegaria hasta 5 min tarde.
export function startWaitlistScheduler(): void {
  if (started) return;
  started = true;

  let running = false;
  cron.schedule('* * * * *', () => {
    if (running) return;
    running = true;
    processExpiredOffers()
      .catch((error) => console.error('[WaitlistScheduler] Error procesando avisos vencidos', error))
      .finally(() => {
        running = false;
      });
  });

  console.log('[WaitlistScheduler] Scheduler de lista de espera iniciado (cada 1 min)');
}
