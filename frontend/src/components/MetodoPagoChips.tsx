import { METODOS_PAGO, METODO_PAGO_LABELS, type MetodoPago } from '../lib/metodoPago';

interface MetodoPagoChipsProps {
  value: MetodoPago;
  onChange: (metodo: MetodoPago) => void;
}

export function MetodoPagoChips({ value, onChange }: MetodoPagoChipsProps) {
  return (
    <div className="quick-field">
      <label>Pago</label>
      <div className="quick-chips">
        {METODOS_PAGO.map((metodo) => (
          <button
            key={metodo}
            type="button"
            className={`quick-chip${value === metodo ? ' active' : ''}`}
            onClick={() => onChange(metodo)}
          >
            {METODO_PAGO_LABELS[metodo]}
          </button>
        ))}
      </div>
    </div>
  );
}
