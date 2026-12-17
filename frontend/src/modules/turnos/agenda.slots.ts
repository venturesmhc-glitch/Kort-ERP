import { allSlots, diaSemanaFromIso, timeToMinutes } from './agenda.utils';
import type { Horario, Turno } from './turnos.types';

export interface SlotInfo {
  hora: string;
  libre: boolean;
  // Primer barbero libre a esa hora (sirve para resolver "Cualquiera").
  barberoId?: string;
}

interface SlotsInput {
  horarios: Horario[];
  turnos: Turno[];
  // Un barbero concreto, o varios (modo "Cualquiera": la hora esta libre si lo esta alguno).
  barberoIds: string[];
  fecha: string;
  slotMinutos: number;
  hoy: string;
  ahoraMin: number;
  // El turno que se esta moviendo no cuenta como ocupado.
  ignorarTurnoId?: string;
}

// Horas del dia para elegir un turno, con las ocupadas marcadas (en vez de
// esconderlas: el barbero ve que el horario existe pero esta tomado). Las que
// ya terminaron hoy no se ofrecen.
export function slotsDelDia({
  horarios,
  turnos,
  barberoIds,
  fecha,
  slotMinutos,
  hoy,
  ahoraMin,
  ignorarTurnoId,
}: SlotsInput): SlotInfo[] {
  const dia = diaSemanaFromIso(fecha);
  const porHora = new Map<string, SlotInfo>();

  for (const barberoId of barberoIds) {
    const horario = horarios.find((h) => h.barberoId === barberoId && h.dia === dia);
    const tomadas = new Set(
      turnos
        .filter((t) => t.barberoId === barberoId && t.fecha === fecha && t.estado !== 'cancelado' && t.id !== ignorarTurnoId)
        .map((t) => t.hora)
    );
    for (const hora of allSlots(horario, slotMinutos)) {
      const actual = porHora.get(hora) ?? { hora, libre: false };
      if (!tomadas.has(hora) && !actual.libre) {
        actual.libre = true;
        actual.barberoId = barberoId;
      }
      porHora.set(hora, actual);
    }
  }

  return [...porHora.values()]
    .filter((s) => fecha !== hoy || timeToMinutes(s.hora) + slotMinutos > ahoraMin)
    .sort((a, b) => a.hora.localeCompare(b.hora));
}
