import { businessDayKey } from '../../utils/businessTime.js';

export interface RevenueEntry {
  amount: number;
  entryDate: Date;
  source: string;
}

// Facturacion = lo cobrado por cortes y por productos. Se resume desde los
// ingresos automaticos de Caja para que Estadisticas y Caja digan lo mismo.
export function summarizeRevenue(entries: RevenueEntry[]) {
  const totalPorDia = new Map<string, number>();
  let totalCortes = 0;
  let totalProductos = 0;

  for (const entry of entries) {
    if (entry.source === 'CUT') totalCortes += entry.amount;
    else totalProductos += entry.amount;
    const day = businessDayKey(entry.entryDate);
    totalPorDia.set(day, (totalPorDia.get(day) ?? 0) + entry.amount);
  }

  const total = totalCortes + totalProductos;
  return {
    total,
    totalCortes,
    totalProductos,
    operaciones: entries.length,
    ticketPromedio: entries.length > 0 ? Math.round(total / entries.length) : 0,
    serieDiaria: [...totalPorDia.entries()]
      .map(([date, totalDia]) => ({ date, total: totalDia }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
