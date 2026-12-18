import { METODOS_PAGO, METODO_PAGO_LABELS, type MetodoPago } from '../lib/metodoPago';

interface PropinaFieldProps {
  amount: number;
  onAmountChange: (amount: number) => void;
  /** Medio de pago de la propina; con monto > 0 se puede elegir. */
  method: MetodoPago;
  onMethodChange: (method: MetodoPago) => void;
}

// Propina opcional al registrar un corte o cobrar un turno. Va entera al
// barbero (no suma a la comision) y no es ingreso de Caja.
export function PropinaField({ amount, onAmountChange, method, onMethodChange }: PropinaFieldProps) {
  return (
    <div className="quick-field">
      <label htmlFor="propina">Propina (opcional)</label>
      <input
        id="propina"
        type="number"
        inputMode="numeric"
        min={0}
        step={100}
        placeholder="0"
        value={amount === 0 ? '' : amount}
        onChange={(e) => onAmountChange(Math.max(0, Math.floor(Number(e.target.value)) || 0))}
      />
      {amount > 0 && (
        <div className="quick-chips" role="group" aria-label="Medio de pago de la propina">
          {METODOS_PAGO.map((metodo) => (
            <button
              key={metodo}
              type="button"
              className={`quick-chip${method === metodo ? ' active' : ''}`}
              onClick={() => onMethodChange(metodo)}
            >
              {METODO_PAGO_LABELS[metodo]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
