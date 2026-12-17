import type { OcupacionDia } from './agenda.groups';

import { inicioSemana, partesFecha, rotuloSemana, DIA_CORTO } from './agenda.week';

interface AgendaSemanaProps {
  fecha: string;
  hoy: string;
  ocupacion: OcupacionDia[];
  onSelect: (fecha: string) => void;
  onCambiarSemana: (delta: number) => void;
}

// Lista de la semana: cantidad de turnos y barra de ocupacion por dia. Un clic
// cambia el dia.
export function AgendaSemana({ fecha, hoy, ocupacion, onSelect, onCambiarSemana }: AgendaSemanaProps) {
  const lunes = inicioSemana(fecha);
  return (
    <nav className="agd-week" aria-label="Semana">
      <div className="agd-week-head">
        <span className="agd-eyebrow">{rotuloSemana(lunes)}</span>
        <span className="agd-week-nav">
          <button type="button" aria-label="Semana anterior" onClick={() => onCambiarSemana(-1)}>
            ‹
          </button>
          <button type="button" aria-label="Semana siguiente" onClick={() => onCambiarSemana(1)}>
            ›
          </button>
        </span>
      </div>
      <div className="agd-week-days">
      {ocupacion.map((dia, index) => {
        const { day } = partesFecha(dia.fecha);
        const esHoy = dia.fecha === hoy;
        const pasado = dia.fecha < hoy;
        const seleccionado = dia.fecha === fecha;
        const sub = dia.cerrado
          ? 'Cerrado'
          : `${dia.turnos} ${pasado || esHoy ? (dia.turnos === 1 ? 'turno' : 'turnos') : dia.turnos === 1 ? 'reservado' : 'reservados'}`;
        return (
          <button
            key={dia.fecha}
            type="button"
            className={`agd-week-day${seleccionado ? ' active' : ''}${dia.cerrado ? ' closed' : ''}`}
            aria-pressed={seleccionado}
            aria-label={`${DIA_CORTO[index]} ${day}${esHoy ? ', hoy' : ''}, ${sub}`}
            aria-current={esHoy ? 'date' : undefined}
            onClick={() => onSelect(dia.fecha)}
          >
            <span className="agd-week-label">
              <strong>
                <span className="agd-dow">{DIA_CORTO[index]}</span> <span className="agd-num">{day}</span>
                {esHoy ? <span className="agd-hoy"> · hoy</span> : null}
              </strong>
              <span>{sub}</span>
            </span>
            <span className="agd-week-track" aria-hidden="true">
              <span style={{ width: `${dia.pct}%` }} />
            </span>
          </button>
        );
      })}
      </div>
    </nav>
  );
}
