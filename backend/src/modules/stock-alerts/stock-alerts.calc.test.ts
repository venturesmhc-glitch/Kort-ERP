import { describe, expect, it } from 'vitest';
import {
  argentinaClock,
  crossedToCritical,
  dailyAverage,
  estimateDaysRemaining,
  isDigestDue,
  stockLevel,
} from './stock-alerts.calc.js';

describe('estimateDaysRemaining', () => {
  it('stock / promedio diario de los ultimos 30 dias, hacia abajo', () => {
    // 60 egresados en 30 dias = 2 por dia; 11 en stock -> 5 dias
    expect(estimateDaysRemaining(11, 60)).toBe(5);
    expect(estimateDaysRemaining(10, 30)).toBe(10);
  });

  it('sin egresos no hay estimacion', () => {
    expect(estimateDaysRemaining(10, 0)).toBeNull();
  });

  it('stock agotado con ventas = 0 dias', () => {
    expect(estimateDaysRemaining(0, 12)).toBe(0);
  });

  it('promedio diario redondeado a un decimal', () => {
    expect(dailyAverage(45)).toBe(1.5);
    expect(dailyAverage(10)).toBe(0.3);
  });
});

describe('stockLevel', () => {
  it('critico por debajo del stock critico, bajo por debajo del minimo', () => {
    expect(stockLevel({ stock: 2, stockMinimo: 10, stockCritico: 3 })).toBe('critico');
    expect(stockLevel({ stock: 8, stockMinimo: 10, stockCritico: 3 })).toBe('bajo');
    expect(stockLevel({ stock: 11, stockMinimo: 10, stockCritico: 3 })).toBeNull();
  });

  it('sin minimo, el critico hace de umbral (igual que Ordenes de compra)', () => {
    expect(stockLevel({ stock: 5, stockMinimo: null, stockCritico: 5 })).toBe('critico');
    expect(stockLevel({ stock: 6, stockMinimo: null, stockCritico: 5 })).toBeNull();
  });

  it('sin umbrales nunca alerta', () => {
    expect(stockLevel({ stock: 0, stockMinimo: null, stockCritico: null })).toBeNull();
  });
});

describe('crossedToCritical', () => {
  it('avisa solo al cruzar, no mientras sigue en critico', () => {
    expect(crossedToCritical({ stock: 5, stockCritico: 3 }, 3)).toBe(true);
    expect(crossedToCritical({ stock: 5, stockCritico: 3 }, 4)).toBe(false);
    expect(crossedToCritical({ stock: 3, stockCritico: 3 }, 2)).toBe(false);
    expect(crossedToCritical({ stock: 5, stockCritico: null }, 0)).toBe(false);
  });
});

describe('resumen diario', () => {
  it('usa la hora de Argentina (UTC-3)', () => {
    // 11:30 UTC = 08:30 en Argentina
    expect(argentinaClock(new Date('2026-12-18T11:30:00Z'))).toEqual({ date: '2026-12-18', minutes: 8 * 60 + 30 });
    // 01:00 UTC del 19 = 22:00 del 18 en Argentina
    expect(argentinaClock(new Date('2026-12-19T01:00:00Z')).date).toBe('2026-12-18');
  });

  it('esta vencido pasada la hora y si no se envio hoy', () => {
    const now = new Date('2026-12-18T12:30:00Z'); // 09:30 AR
    expect(isDigestDue(now, '09:00', null)).toBe(true);
    expect(isDigestDue(now, '09:00', '2026-12-17')).toBe(true);
    expect(isDigestDue(now, '09:00', '2026-12-18')).toBe(false);
    expect(isDigestDue(now, '10:00', null)).toBe(false);
  });
});
