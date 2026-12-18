import { useState } from 'react';
import type { SlotInfo } from './agenda.slots';
import { diasRapidos, etiquetaDia } from './turno.format';

interface DiaChipsProps {
  value: string;
  hoy: string;
  onChange: (fecha: string) => void;
}

// Hoy + los 3 dias siguientes a un toque, y "Otro dia" para el resto.
export function DiaChips({ value, hoy, onChange }: DiaChipsProps) {
  const rapidos = diasRapidos(hoy);
  const esOtro = !rapidos.includes(value);
  const [verFecha, setVerFecha] = useState(false);

  return (
    <div className="tp-group">
      <div className="tp-chips" role="group" aria-label="Día">
        {rapidos.map((dia) => (
          <button
            key={dia}
            type="button"
            className={`tp-chip${value === dia ? ' active' : ''}`}
            aria-pressed={value === dia}
            onClick={() => {
              setVerFecha(false);
              onChange(dia);
            }}
          >
            {etiquetaDia(dia, hoy)}
          </button>
        ))}
        <button
          type="button"
          className={`tp-chip${esOtro || verFecha ? ' active' : ''}`}
          aria-pressed={esOtro || verFecha}
          onClick={() => setVerFecha((v) => !v)}
        >
          Otro día
        </button>
      </div>
      {(verFecha || esOtro) && (
        <input
          type="date"
          className="tp-date"
          aria-label="Elegir otro día"
          min={hoy}
          value={value}
          onChange={(event) => event.target.value && onChange(event.target.value)}
        />
      )}
    </div>
  );
}

interface HoraChipsProps {
  slots: SlotInfo[];
  value: string;
  onChange: (hora: string) => void;
  vacio?: string;
}

// Horas del dia: las ocupadas se ven tachadas y no se pueden tocar.
export function HoraChips({ slots, value, onChange, vacio }: HoraChipsProps) {
  if (slots.length === 0) {
    return <span className="text-muted">{vacio ?? 'Sin horarios ese día. Probá con otro día u otro barbero.'}</span>;
  }
  return (
    <div className="tp-chips" role="group" aria-label="Horario">
      {slots.map((slot) => (
        <button
          key={slot.hora}
          type="button"
          disabled={!slot.libre}
          aria-pressed={value === slot.hora}
          aria-label={slot.libre ? slot.hora : `${slot.hora}, ocupado`}
          className={`tp-chip tp-chip--hora${value === slot.hora ? ' active' : ''}${slot.libre ? '' : ' taken'}`}
          onClick={() => onChange(slot.hora)}
        >
          {slot.hora}
        </button>
      ))}
    </div>
  );
}
