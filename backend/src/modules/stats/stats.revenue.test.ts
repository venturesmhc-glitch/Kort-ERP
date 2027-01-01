import { describe, expect, it } from 'vitest';
import { summarizeRevenue } from './stats.revenue.js';

describe('summarizeRevenue', () => {
  it('suma cortes y productos, y el ticket sale de todos los cobros', () => {
    const result = summarizeRevenue([
      { amount: 12000, source: 'CUT', entryDate: new Date('2026-12-01T15:00:00Z') },
      { amount: 18000, source: 'CUT', entryDate: new Date('2026-12-02T15:00:00Z') },
      { amount: 9000, source: 'SALE', entryDate: new Date('2026-12-01T16:00:00Z') },
    ]);
    expect(result).toMatchObject({ total: 39000, totalCortes: 30000, totalProductos: 9000, operaciones: 3, ticketPromedio: 13000 });
    expect(result.serieDiaria).toEqual([
      { date: '2026-12-01', total: 21000 },
      { date: '2026-12-02', total: 18000 },
    ]);
  });

  it('un cobro a las 22 hs cuenta en ese dia del negocio, no en el siguiente', () => {
    const { serieDiaria } = summarizeRevenue([{ amount: 100, source: 'CUT', entryDate: new Date('2026-12-02T01:00:00Z') }]);
    expect(serieDiaria).toEqual([{ date: '2026-12-01', total: 100 }]);
  });

  it('sin cobros no divide por cero', () => {
    expect(summarizeRevenue([])).toMatchObject({ total: 0, ticketPromedio: 0, serieDiaria: [] });
  });
});
