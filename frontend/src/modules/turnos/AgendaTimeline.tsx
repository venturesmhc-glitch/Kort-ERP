import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { listBarberosRequest } from '../users/users.api';
import type { AppUser } from '../users/users.types';
import type { Horario, Turno, TurnoEstado } from './turnos.types';
import { diaSemanaFromIso, minutesToTime, nowMinutes, timeToMinutes } from './agenda.utils';
import { formatDate, shiftIso, todayIso } from '../../lib/format';
import { EmptyState } from '../../components/AsyncState';
import { listActiveCatalogItemsRequest } from '../catalogs/catalogs.api';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { useAuth } from '../auth/AuthContext';
import { QuickTurnoSheet } from './QuickTurnoSheet';
import { TurnoSheet } from './TurnoSheet';
import type { CobroExtra } from './turnos.api';

const HOUR_HEIGHT = 60;
const DEFAULT_START_HOUR = 9;
const DEFAULT_END_HOUR = 20;

interface AgendaTimelineProps {
  turnos: Turno[];
  horarios: Horario[];
  slotMinutos: number;
  onEstadoChange: (id: string, estado: TurnoEstado, cobro?: CobroExtra) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  // Recarga la agenda despues de cargar un turno desde la carga rapida.
  onCreated: (turno: Turno) => void;
  // Avisa que fecha se esta mirando, para cargar a demanda el mes si falta.
  onVisibleDateChange?: (fecha: string) => void;
}

function computeFreeGaps(rangeStart: number, rangeEnd: number, occupied: [number, number][], minGap: number) {
  const gaps: [number, number][] = [];
  let cursor = rangeStart;
  for (const [start, end] of occupied) {
    if (start > cursor) gaps.push([cursor, Math.min(start, rangeEnd)]);
    cursor = Math.max(cursor, end);
  }
  if (cursor < rangeEnd) gaps.push([cursor, rangeEnd]);
  return gaps.filter(([start, end]) => end - start >= minGap);
}

export function AgendaTimeline({ turnos, horarios, slotMinutos, onEstadoChange, onDelete, onCreated, onVisibleDateChange }: AgendaTimelineProps) {
  const { user } = useAuth();
  const lockedBarberoId = user?.role === 'BARBERO' ? user.id : undefined;
  const [tiposCorte, setTiposCorte] = useState<CatalogItem[]>([]);
  const [quick, setQuick] = useState<{ barberoId: string; fecha: string; hora?: string } | null>(null);
  const [barberos, setBarberos] = useState<AppUser[]>([]);
  // El Barbero abre la agenda ya filtrada en su propia columna.
  const [profesionalFiltro, setProfesionalFiltro] = useState<string | 'todos'>(lockedBarberoId ?? 'todos');
  const [fechaSeleccionada, setFechaSeleccionada] = useState(todayIso());
  const [turnoAbierto, setTurnoAbierto] = useState<Turno | null>(null);
  const [actualizandoId, setActualizandoId] = useState<string | null>(null);

  async function handleQuickEstadoChange(event: MouseEvent, turno: Turno, estado: TurnoEstado) {
    event.stopPropagation();
    if (actualizandoId) return;
    setActualizandoId(turno.id);
    try {
      await onEstadoChange(turno.id, estado);
    } finally {
      setActualizandoId(null);
    }
  }

  useEffect(() => {
    listBarberosRequest()
      .then(setBarberos)
      .catch(() => undefined);
    listActiveCatalogItemsRequest('tipos-corte')
      .then(setTiposCorte)
      .catch(() => undefined);
  }, []);

  // Acceso directo "Nuevo turno" desde el Inicio / boton (+): /admin/turnos?nuevo=1
  // abre la carga rapida apenas hay barberos y tipos de corte cargados.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('nuevo') !== '1') return;
    if (barberos.length === 0 || tiposCorte.length === 0) return;
    openQuick();
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, barberos, tiposCorte]);

  // Al abrir la agenda de hoy, centrar la linea "AHORA" (en celular la jornada
  // no entra en pantalla y el barbero tenia que scrollear a buscar el turno).
  const scrolledToNow = useRef(false);
  useEffect(() => {
    if (scrolledToNow.current || barberos.length === 0) return;
    const line = document.querySelector('.agenda-now-line');
    if (line) {
      scrolledToNow.current = true;
      line.scrollIntoView({ block: 'center' });
    }
  });

  useEffect(() => {
    onVisibleDateChange?.(fechaSeleccionada);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fechaSeleccionada]);

  function openQuick(hora?: string, barberoId?: string) {
    const defaultBarbero =
      barberoId ?? lockedBarberoId ?? (profesionalFiltro !== 'todos' ? profesionalFiltro : barberos[0]?.id) ?? '';
    setQuick({ barberoId: defaultBarbero, fecha: fechaSeleccionada, hora });
  }

  const diaSemana = diaSemanaFromIso(fechaSeleccionada);
  const dateTurnos = useMemo(
    () => turnos.filter((t) => t.fecha === fechaSeleccionada),
    [turnos, fechaSeleccionada]
  );

  const barberosToShow = profesionalFiltro === 'todos' ? barberos : barberos.filter((b) => b.id === profesionalFiltro);

  const { startHour, endHour } = useMemo(() => {
    const points: number[] = [];
    horarios
      .filter((h) => h.dia === diaSemana && (profesionalFiltro === 'todos' || h.barberoId === profesionalFiltro))
      .forEach((h) => {
        points.push(timeToMinutes(h.horaInicio), timeToMinutes(h.horaFin));
      });
    dateTurnos
      .filter((t) => profesionalFiltro === 'todos' || t.barberoId === profesionalFiltro)
      .forEach((t) => {
        points.push(timeToMinutes(t.hora), timeToMinutes(t.hora) + slotMinutos);
      });
    if (points.length === 0) return { startHour: DEFAULT_START_HOUR, endHour: DEFAULT_END_HOUR };
    const min = Math.min(...points, DEFAULT_START_HOUR * 60);
    const max = Math.max(...points, DEFAULT_END_HOUR * 60);
    return { startHour: Math.floor(min / 60), endHour: Math.ceil(max / 60) };
  }, [horarios, dateTurnos, diaSemana, profesionalFiltro, slotMinutos]);

  const hours = Array.from({ length: Math.max(1, endHour - startHour) }, (_, i) => startHour + i);
  const trackHeight = (endHour - startHour) * HOUR_HEIGHT;
  const rangeStartMin = startHour * 60;
  const isToday = fechaSeleccionada === todayIso();
  const nowM = nowMinutes();
  const nowTop = ((nowM - rangeStartMin) / 60) * HOUR_HEIGHT;
  const showNowLine = isToday && nowM >= rangeStartMin && nowM <= endHour * 60;

  const dateLabel = formatDate(fechaSeleccionada).replace(/\/\d{4}$/, '');

  function eventaStyleFor(turno: Turno) {
    const top = ((timeToMinutes(turno.hora) - rangeStartMin) / 60) * HOUR_HEIGHT + 1;
    // El alto nunca puede superar el espacio real entre turnos consecutivos
    // (slotMinutos en pixeles) o dos turnos seguidos se pisan visualmente.
    const height = Math.max(18, (slotMinutos / 60) * HOUR_HEIGHT - 2);
    return { top, height };
  }

  function estadoDeTurno(turno: Turno): 'current' | 'pending' | 'cancelled' | 'normal' {
    if (turno.estado === 'cancelado') return 'cancelled';
    const inicio = timeToMinutes(turno.hora);
    if (isToday && turno.estado !== 'completado' && nowM >= inicio && nowM < inicio + slotMinutos) return 'current';
    if (turno.estado === 'pendiente') return 'pending';
    return 'normal';
  }

  function renderColumn(barbero: AppUser) {
    const eventos = dateTurnos.filter((t) => t.barberoId === barbero.id);
    const horario = horarios.find((h) => h.barberoId === barbero.id && h.dia === diaSemana);
    // Incluye los cancelados: siguen dibujandose en su horario, asi que ese
    // espacio no puede marcarse "Libre" tambien o el hueco queda superpuesto
    // con la tarjeta del turno cancelado.
    const occupied: [number, number][] = eventos
      .map((t): [number, number] => [timeToMinutes(t.hora), timeToMinutes(t.hora) + slotMinutos])
      .sort((a, b) => a[0] - b[0]);
    const gaps = horario
      ? computeFreeGaps(
          Math.max(rangeStartMin, timeToMinutes(horario.horaInicio)),
          Math.min(endHour * 60, timeToMinutes(horario.horaFin)),
          occupied,
          slotMinutos
        )
      : [];

    return (
      <div className="agenda-column" key={barbero.id}>
        <div className="agenda-column-head">{barbero.firstName}</div>
        <div className="agenda-column-track" style={{ height: trackHeight }}>
          {showNowLine && (
            <div className="agenda-now-line" style={{ top: nowTop }}>
              <span className="agenda-now-label font-mono">AHORA</span>
            </div>
          )}
          {gaps.map(([start, end]) => {
            const gapStyle = {
              top: ((start - rangeStartMin) / 60) * HOUR_HEIGHT + 1,
              height: ((end - start) / 60) * HOUR_HEIGHT - 2,
            };
            // Tocar un hueco libre abre la carga rapida con barbero y hora
            // ya elegidos. Un Barbero solo puede cargar en su propia columna.
            if (lockedBarberoId && lockedBarberoId !== barbero.id) {
              return (
                <div key={`gap-${start}`} className="agenda-gap" style={gapStyle}>
                  Libre
                </div>
              );
            }
            return (
              <button
                key={`gap-${start}`}
                type="button"
                className="agenda-gap agenda-gap-action"
                style={gapStyle}
                onClick={() => openQuick(minutesToTime(start), barbero.id)}
              >
                + Libre
              </button>
            );
          })}
          {eventos.map((turno) => {
            const estado = estadoDeTurno(turno);
            const { top, height } = eventaStyleFor(turno);
            const progresoPct =
              estado === 'current'
                ? Math.min(100, Math.max(0, ((nowM - timeToMinutes(turno.hora)) / slotMinutos) * 100))
                : 0;
            // Accion rapida del turno: un pendiente futuro se confirma con un
            // toque; si ya es la hora (o confirmado) el toque abre la hoja de
            // cobro, donde se puede ajustar el servicio o marcar "no vino".
            const llego =
              turno.fecha < todayIso() || (turno.fecha === todayIso() && timeToMinutes(turno.hora) <= nowM);
            const accion: 'confirmar' | 'cobrar' | null =
              turno.estado === 'confirmado'
                ? 'cobrar'
                : turno.estado === 'pendiente'
                  ? llego
                    ? 'cobrar'
                    : 'confirmar'
                  : null;
            return (
              <div
                key={turno.id}
                role="button"
                tabIndex={0}
                className={`agenda-event${estado !== 'normal' ? ` ${estado}` : ''}`}
                style={{ top, height }}
                onClick={() => setTurnoAbierto(turno)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setTurnoAbierto(turno);
                  }
                }}
              >
                <div className="agenda-event-name">
                  {turno.clienteNombre} {turno.clienteApellido}
                </div>
                <div className="agenda-event-sub">
                  {turno.tipoCorteNombre} · {turno.hora}
                </div>
                {estado === 'current' && (
                  <div className="agenda-event-progress">
                    <div className="agenda-event-progress-fill" style={{ width: `${progresoPct}%` }} />
                  </div>
                )}
                {accion && (
                  <button
                    type="button"
                    className="agenda-event-quick-action"
                    title={accion === 'confirmar' ? 'Confirmar turno' : 'Cobrar'}
                    aria-label={accion === 'confirmar' ? 'Confirmar turno' : 'Cobrar'}
                    disabled={actualizandoId === turno.id}
                    onClick={(event) => {
                      if (accion === 'confirmar') {
                        handleQuickEstadoChange(event, turno, 'confirmado');
                      } else {
                        event.stopPropagation();
                        setTurnoAbierto(turno);
                      }
                    }}
                  >
                    {actualizandoId === turno.id ? '…' : accion === 'confirmar' ? '✓' : '$'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="agenda-toolbar">
        <div className="agenda-toolbar-pills">
          <button
            type="button"
            className={`agenda-pill${profesionalFiltro === 'todos' ? ' active' : ''}`}
            onClick={() => setProfesionalFiltro('todos')}
          >
            Todos
          </button>
          {barberos.map((barbero) => (
            <button
              key={barbero.id}
              type="button"
              className={`agenda-pill${profesionalFiltro === barbero.id ? ' active' : ''}`}
              onClick={() => setProfesionalFiltro(barbero.id)}
            >
              {barbero.firstName}
            </button>
          ))}
        </div>
        <button type="button" className="button-primary" title="Nuevo turno (N)" onClick={() => openQuick()}>
          + Turno
        </button>
        <div className="agenda-date-nav">
          <button
            type="button"
            className="agenda-date-btn"
            onClick={() => setFechaSeleccionada((f) => shiftIso(f, -1))}
            aria-label="Dia anterior"
          >
            ‹
          </button>
          <span className="agenda-date-label">{dateLabel}</span>
          <button
            type="button"
            className="agenda-date-btn"
            onClick={() => setFechaSeleccionada((f) => shiftIso(f, 1))}
            aria-label="Dia siguiente"
          >
            ›
          </button>
        </div>
      </div>

      {barberosToShow.length === 0 ? (
        <EmptyState message="No hay profesionales activos para mostrar la agenda." />
      ) : (
        <div className="agenda-body">
          <div className="agenda-hours-rail">
            {hours.map((hour) => (
              <div key={hour}>{String(hour).padStart(2, '0')}:00</div>
            ))}
          </div>
          <div className="agenda-columns">{barberosToShow.map(renderColumn)}</div>
        </div>
      )}

      {turnoAbierto && (
        <TurnoSheet
          turno={turnoAbierto}
          tiposCorte={tiposCorte}
          onClose={() => setTurnoAbierto(null)}
          onConfirmar={async (turno) => {
            if (await onEstadoChange(turno.id, 'confirmado')) setTurnoAbierto(null);
          }}
          onCobrar={async (turno, cobro) => {
            if (await onEstadoChange(turno.id, 'completado', cobro)) setTurnoAbierto(null);
          }}
          onEliminar={async (turno) => {
            if (await onDelete(turno.id)) setTurnoAbierto(null);
          }}
        />
      )}

      {quick && (
        <QuickTurnoSheet
          barberos={barberos}
          horarios={horarios}
          turnos={turnos}
          slotMinutos={slotMinutos}
          tiposCorte={tiposCorte}
          lockedBarberoId={lockedBarberoId}
          initial={quick}
          onClose={() => setQuick(null)}
          onCreated={onCreated}
        />
      )}
    </div>
  );
}
