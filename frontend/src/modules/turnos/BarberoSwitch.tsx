import type { CSSProperties } from 'react';
import type { AppUser } from '../users/users.types';
import type { BarberoFiltro } from './agenda.groups';

interface BarberoSwitchProps {
  barberos: AppUser[];
  colores: Map<string, string>;
  value: BarberoFiltro;
  onChange: (value: BarberoFiltro) => void;
}

// Selector de barbero de la agenda: Todos + uno por barbero, con su punto de color.
export function BarberoSwitch({ barberos, colores, value, onChange }: BarberoSwitchProps) {
  return (
    <div className="agd-switch" role="group" aria-label="Filtrar por barbero">
      <button
        type="button"
        className={`agd-switch-btn${value === 'todos' ? ' active' : ''}`}
        aria-pressed={value === 'todos'}
        onClick={() => onChange('todos')}
      >
        Todos
      </button>
      {barberos.map((barbero) => (
        <button
          key={barbero.id}
          type="button"
          className={`agd-switch-btn${value === barbero.id ? ' active' : ''}`}
          aria-pressed={value === barbero.id}
          onClick={() => onChange(barbero.id)}
        >
          <span
            className="agd-dot"
            style={{ '--agd-barber': colores.get(barbero.id) } as CSSProperties}
            aria-hidden="true"
          />
          {barbero.firstName}
        </button>
      ))}
    </div>
  );
}
