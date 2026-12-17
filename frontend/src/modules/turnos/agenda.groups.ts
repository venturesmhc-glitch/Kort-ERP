import { diaSemanaFromIso, freeSlots, minutesToTime, timeToMinutes } from './agenda.utils';
import type { Horario, Turno } from './turnos.types';

// Agrupamiento de la agenda "Lista viva": un solo listado cronologico del dia,
// todos los barberos mezclados, ordenado por lo que hay que hacer ahora. Todo
// se deriva de los turnos, los horarios y la hora actual: no hay estado propio.

// Lo que queda a mas de esto desde ahora se pliega en "Mas tarde".
export const MAS_TARDE_MIN = 90;

export type BarberoFiltro = string | 'todos';

export interface TurnoFila {
  kind: 'turno';
  key: string;
  turno: Turno;
  inicioMin: number;
}

// Un hueco libre. Si varios barberos estan libres a la misma hora, es una sola
// fila con todos ellos.
export interface HuecoFila {
  kind: 'hueco';
  key: string;
  hora: string;
  inicioMin: number;
  barberoIds: string[];
}

export type AgendaFila = TurnoFila | HuecoFila;

export interface EnSilla {
  turno: Turno;
  restanMin: number;
  progresoPct: number;
}

export interface MasTarde {
  desde: string;
  hasta: string;
  turnos: number;
  huecos: number;
  filas: AgendaFila[];
}

export interface AgendaGroups {
  esHoy: boolean;
  esPasado: boolean;
  // Ningun barbero (de los visibles) atiende ese dia.
  cerrado: boolean;
  cobrados: Turno[];
  sinConfirmar: Turno[];
  atrasados: Turno[];
  enSilla: EnSilla[];
  proximos: AgendaFila[];
  masTarde: MasTarde | null;
  // Huecos libres que todavia se pueden ocupar (sin agrupar por hora).
  huecosRestantes: number;
}

export interface AgendaInput {
  turnos: Turno[];
  horarios: Horario[];
  // Barberos en el orden en que se muestran (define el desempate de las filas).
  barberoIds: string[];
  slotMinutos: number;
  fecha: string;
  hoy: string;
  ahoraMin: number;
  filtro: BarberoFiltro;
}

const ABIERTO = new Set(['pendiente', 'confirmado']);

function compareFilas(order: Map<string, number>) {
  return (a: AgendaFila, b: AgendaFila) => {
    if (a.inicioMin !== b.inicioMin) return a.inicioMin - b.inicioMin;
    // Un hueco va antes que los turnos de la misma hora.
    if (a.kind !== b.kind) return a.kind === 'hueco' ? -1 : 1;
    if (a.kind === 'turno' && b.kind === 'turno') {
      return (order.get(a.turno.barberoId) ?? 0) - (order.get(b.turno.barberoId) ?? 0);
    }
    return 0;
  };
}

export function buildAgenda(input: AgendaInput): AgendaGroups {
  const { turnos, horarios, barberoIds, slotMinutos, fecha, hoy, ahoraMin, filtro } = input;
  const esHoy = fecha === hoy;
  const esPasado = fecha < hoy;
  const order = new Map(barberoIds.map((id, index) => [id, index]));
  const visibles = new Set(filtro === 'todos' ? barberoIds : [filtro]);

  const delDia = turnos.filter((t) => t.fecha === fecha && visibles.has(t.barberoId));
  const vigentes = delDia.filter((t) => t.estado !== 'cancelado');
  const abiertos = vigentes.filter((t) => ABIERTO.has(t.estado));
  const cobrados = vigentes.filter((t) => t.estado === 'completado');

  const dia = diaSemanaFromIso(fecha);
  const horariosDia = horarios.filter((h) => h.dia === dia && visibles.has(h.barberoId));
  const cerrado = horariosDia.length === 0;

  const inicio = (t: Turno) => timeToMinutes(t.hora);
  const enSilla: EnSilla[] = [];
  const atrasados: Turno[] = [];
  const futuros: Turno[] = [];
  for (const turno of abiertos) {
    const ini = inicio(turno);
    if (esPasado) atrasados.push(turno);
    else if (!esHoy) futuros.push(turno);
    else if (ahoraMin >= ini + slotMinutos) atrasados.push(turno);
    else if (ahoraMin >= ini) {
      enSilla.push({
        turno,
        restanMin: ini + slotMinutos - ahoraMin,
        progresoPct: Math.min(100, Math.max(0, ((ahoraMin - ini) / slotMinutos) * 100)),
      });
    } else futuros.push(turno);
  }

  const porHora = (a: Turno, b: Turno) =>
    inicio(a) - inicio(b) || (order.get(a.barberoId) ?? 0) - (order.get(b.barberoId) ?? 0);
  atrasados.sort(porHora);
  enSilla.sort((a, b) => porHora(a.turno, b.turno));

  // "Sin confirmar": pendientes que todavia no pasaron (hoy) o de dias futuros.
  const sinConfirmar = abiertos
    .filter((t) => t.estado === 'pendiente' && !esPasado && (!esHoy || ahoraMin < inicio(t) + slotMinutos))
    .sort(porHora);

  // Huecos libres por barbero y por horario, agrupando los de igual hora.
  const huecosPorHora = new Map<number, string[]>();
  let huecosRestantes = 0;
  if (!esPasado) {
    for (const barberoId of barberoIds) {
      if (!visibles.has(barberoId)) continue;
      const horario = horariosDia.find((h) => h.barberoId === barberoId);
      const turnosBarbero = delDia.filter((t) => t.barberoId === barberoId);
      for (const hora of freeSlots(horario, turnosBarbero, slotMinutos)) {
        const ini = timeToMinutes(hora);
        // El hueco en curso (ej. 14:00 cuando son las 14:20) todavia se puede cargar.
        if (esHoy && ini + slotMinutos <= ahoraMin) continue;
        huecosPorHora.set(ini, [...(huecosPorHora.get(ini) ?? []), barberoId]);
        huecosRestantes += 1;
      }
    }
  }

  const filas: AgendaFila[] = [
    ...futuros.map((turno): AgendaFila => ({ kind: 'turno', key: turno.id, turno, inicioMin: inicio(turno) })),
    ...[...huecosPorHora.entries()].map(
      ([ini, ids]): AgendaFila => ({
        kind: 'hueco',
        key: `hueco-${ini}`,
        hora: minutesToTime(ini),
        inicioMin: ini,
        barberoIds: ids,
      })
    ),
  ].sort(compareFilas(order));

  let proximos = filas;
  let masTarde: MasTarde | null = null;
  if (esHoy) {
    const limite = ahoraMin + MAS_TARDE_MIN;
    proximos = filas.filter((f) => f.inicioMin <= limite);
    const tarde = filas.filter((f) => f.inicioMin > limite);
    if (tarde.length > 0) {
      masTarde = {
        desde: minutesToTime(tarde[0].inicioMin),
        hasta: minutesToTime(tarde[tarde.length - 1].inicioMin + slotMinutos),
        turnos: tarde.filter((f) => f.kind === 'turno').length,
        huecos: tarde.reduce((sum, f) => sum + (f.kind === 'hueco' ? f.barberoIds.length : 0), 0),
        filas: tarde,
      };
    }
  }

  return {
    esHoy,
    esPasado,
    cerrado,
    cobrados: cobrados.sort(porHora),
    sinConfirmar,
    atrasados,
    enSilla,
    proximos,
    masTarde,
    huecosRestantes,
  };
}

export interface OcupacionDia {
  fecha: string;
  turnos: number;
  slots: number;
  cerrado: boolean;
  // 0..100
  pct: number;
}

/** Turnos cargados vs. capacidad del dia (para la lista de la semana). */
export function ocupacionDia(
  fecha: string,
  turnos: Turno[],
  horarios: Horario[],
  barberoIds: string[],
  slotMinutos: number,
  filtro: BarberoFiltro
): OcupacionDia {
  const visibles = new Set(filtro === 'todos' ? barberoIds : [filtro]);
  const dia = diaSemanaFromIso(fecha);
  const horariosDia = horarios.filter((h) => h.dia === dia && visibles.has(h.barberoId));
  const slots =
    slotMinutos > 0
      ? horariosDia.reduce(
          (sum, h) => sum + Math.max(0, Math.floor((timeToMinutes(h.horaFin) - timeToMinutes(h.horaInicio)) / slotMinutos)),
          0
        )
      : 0;
  const cargados = turnos.filter((t) => t.fecha === fecha && t.estado !== 'cancelado' && visibles.has(t.barberoId)).length;
  return {
    fecha,
    turnos: cargados,
    slots,
    cerrado: horariosDia.length === 0,
    pct: slots > 0 ? Math.min(100, Math.round((cargados / slots) * 100)) : 0,
  };
}
