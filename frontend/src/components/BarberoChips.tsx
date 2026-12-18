import type { AppUser } from '../modules/users/users.types';

interface BarberoChipsProps {
  barberos: AppUser[];
  value: string;
  onChange: (barberoId: string) => void;
  label?: string;
}

// Selector de "quien hace el corte" a la vista y de un toque. Con un solo
// barbero no hay nada que elegir, asi que no se muestra.
export function BarberoChips({ barberos, value, onChange, label = 'Barbero' }: BarberoChipsProps) {
  if (barberos.length < 2) return null;
  return (
    <div className="quick-field">
      <label>{label}</label>
      <div className="quick-chips">
        {barberos.map((barbero) => (
          <button
            key={barbero.id}
            type="button"
            className={`quick-chip${value === barbero.id ? ' active' : ''}`}
            onClick={() => onChange(barbero.id)}
          >
            {barbero.firstName} {barbero.lastName}
          </button>
        ))}
      </div>
    </div>
  );
}
