import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

// Filtro opcional por rango de dias (inclusive) para los listados operativos
// que crecen sin limite (turnos, cortes). Sin desde/hasta devuelve todo, como
// antes. El rango se arma con el mismo criterio de hora local del servidor que
// usa el resto del modulo Turnos (ver combineDateTime), asi que los clientes
// piden una ventana con un dia de margen y filtran el dia exacto en pantalla.
export const dateRangeQuerySchema = z.object({
  desde: z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)').optional(),
  hasta: z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)').optional(),
});

export type DateRangeQuery = z.infer<typeof dateRangeQuerySchema>;

export function toDateFilter(range: DateRangeQuery): { gte?: Date; lte?: Date } | undefined {
  if (!range.desde && !range.hasta) return undefined;
  return {
    ...(range.desde ? { gte: new Date(`${range.desde}T00:00:00`) } : {}),
    ...(range.hasta ? { lte: new Date(`${range.hasta}T23:59:59.999`) } : {}),
  };
}
