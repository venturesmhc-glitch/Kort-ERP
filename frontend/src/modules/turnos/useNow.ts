import { useEffect, useState } from 'react';
import { nowMinutes } from './agenda.utils';
import { todayIso } from '../../lib/format';

// Hora actual (minutos desde medianoche) y fecha de hoy, refrescadas cada 30 s
// para que "En silla", las barras de progreso y los huecos avancen solos sin
// recargar la pagina.
export function useNow(): { ahoraMin: number; hoy: string } {
  const [state, setState] = useState(() => ({ ahoraMin: nowMinutes(), hoy: todayIso() }));
  useEffect(() => {
    const id = window.setInterval(() => {
      setState((prev) => {
        const next = { ahoraMin: nowMinutes(), hoy: todayIso() };
        return prev.ahoraMin === next.ahoraMin && prev.hoy === next.hoy ? prev : next;
      });
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);
  return state;
}
