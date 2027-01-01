import { z } from 'zod';
import { businessDayFilter } from './businessTime.js';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

// Filtro opcional por rango de dias (inclusive) para los listados operativos
// que crecen sin limite (turnos, cortes). Sin desde/hasta devuelve todo, como
// antes. Los dias son del negocio (ver
// businessTime.ts).
export const dateRangeQuerySchema = z.object({
  desde: z.string().regex(dateRegex, 'Fecha inválida (YYYY-MM-DD)').optional(),
  hasta: z.string().regex(dateRegex, 'Fecha inválida (YYYY-MM-DD)').optional(),
});

export type DateRangeQuery = z.infer<typeof dateRangeQuerySchema>;

export function toDateFilter(range: DateRangeQuery): { gte?: Date; lte?: Date } | undefined {
  return businessDayFilter(range.desde, range.hasta);
}
