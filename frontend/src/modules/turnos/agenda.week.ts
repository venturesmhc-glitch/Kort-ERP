import { shiftIso } from '../../lib/format';
import { diaSemanaFromIso } from './agenda.utils';
import { DIAS_SEMANA } from './turnos.types';

export const DIA_CORTO = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Lunes de la semana (lun..dom) que contiene a la fecha. */
export function inicioSemana(fecha: string): string {
  return shiftIso(fecha, -DIAS_SEMANA.indexOf(diaSemanaFromIso(fecha)));
}

export function partesFecha(fecha: string) {
  const [, month, day] = fecha.split('-').map(Number);
  return { day, month: MES_CORTO[month - 1] };
}

export function rotuloSemana(lunes: string): string {
  const a = partesFecha(lunes);
  const b = partesFecha(shiftIso(lunes, 6));
  return a.month === b.month
    ? `SEMANA ${a.day} – ${b.day} ${b.month.toUpperCase()}`
    : `SEMANA ${a.day} ${a.month.toUpperCase()} – ${b.day} ${b.month.toUpperCase()}`;
}

