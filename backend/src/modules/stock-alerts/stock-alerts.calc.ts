// Calculos puros de las alertas de stock avanzadas (Plan Integral).

export const CONSUMPTION_WINDOW_DAYS = 30;

export type StockLevel = 'critico' | 'bajo';

interface ThresholdArticle {
  stock: number;
  stockMinimo: number | null;
  stockCritico: number | null;
}

// Mismo criterio que articles.service.ts (listLowStock): el umbral de "bajo"
// es stockMinimo, o stockCritico si no hay minimo cargado.
export function stockLevel(article: ThresholdArticle): StockLevel | null {
  if (article.stockCritico !== null && article.stock <= article.stockCritico) return 'critico';
  const threshold = article.stockMinimo ?? article.stockCritico;
  if (threshold !== null && article.stock <= threshold) return 'bajo';
  return null;
}

// Un egreso hizo cruzar al articulo de "arriba del critico" a "en critico o
// menos". Quedarse en critico en egresos siguientes no vuelve a avisar.
export function crossedToCritical(article: { stock: number; stockCritico: number | null }, nextStock: number): boolean {
  return article.stockCritico !== null && article.stock > article.stockCritico && nextStock <= article.stockCritico;
}

// Dias de stock restante segun lo egresado (ventas y consumos) en los ultimos
// 30 dias. null = sin egresos en la ventana: no hay base para estimar.
export function estimateDaysRemaining(stock: number, outLast30Days: number): number | null {
  if (outLast30Days <= 0) return null;
  if (stock <= 0) return 0;
  const dailyAverage = outLast30Days / CONSUMPTION_WINDOW_DAYS;
  return Math.floor(stock / dailyAverage);
}

export function dailyAverage(outLast30Days: number): number {
  return Math.round((outLast30Days / CONSUMPTION_WINDOW_DAYS) * 10) / 10;
}

// ---------------------------------------------------------------------------
// Resumen diario: hora de Argentina (UTC-3 todo el anio, sin horario de verano)
// ---------------------------------------------------------------------------

export const DIGEST_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function argentinaClock(now: Date): { date: string; minutes: number } {
  const local = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return {
    date: local.toISOString().slice(0, 10),
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

// Toca enviar el resumen si ya paso la hora configurada hoy y todavia no se
// envio hoy. Si el servidor estuvo apagado a esa hora, sale cuando vuelve.
export function isDigestDue(now: Date, digestTime: string, lastDigestDate: string | null): boolean {
  const clock = argentinaClock(now);
  return clock.minutes >= timeToMinutes(digestTime) && lastDigestDate !== clock.date;
}
