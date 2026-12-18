import { useEffect, useState } from 'react';
import {
  FRANJA_OPTIONS,
  getPublicWaitlistConfigRequest,
  joinWaitlistRequest,
  type WaitlistFranja,
} from './waitlist.api';
import { toErrorMessage } from '../../components/AsyncState';
import { formatDate } from '../../lib/format';

interface WaitlistJoinProps {
  nombre: string;
  apellido: string;
  telefono: string;
  /** Vacio = "me da igual el profesional". */
  barberoId: string;
  fecha: string;
  tiposCorte: { id: string; nombre: string }[];
}

// Se muestra en el paso "Fecha y horario" del wizard cuando no hay horarios
// para el dia elegido. No renderiza nada si el negocio no activo la lista.
export function WaitlistJoin({ nombre, apellido, telefono, barberoId, fecha, tiposCorte }: WaitlistJoinProps) {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [tipoCorteId, setTipoCorteId] = useState('');
  const [franja, setFranja] = useState<WaitlistFranja>('CUALQUIERA');
  const [saving, setSaving] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getPublicWaitlistConfigRequest()
      .then((config) => setEnabled(config.enabled))
      .catch(() => setEnabled(false));
  }, []);

  // Cambiar de dia o de profesional arma una anotacion distinta.
  useEffect(() => {
    setJoined(false);
    setError(null);
  }, [fecha, barberoId]);

  if (!enabled) return null;

  if (joined) {
    return (
      <p className="wizard-note">
        ¡Listo! Te anotamos en la lista de espera del {formatDate(fecha)}. Si se libera un horario, te avisamos por
        WhatsApp.
      </p>
    );
  }

  async function handleJoin() {
    setError(null);
    if (!tipoCorteId) {
      setError('Elegí el servicio que querés hacerte.');
      return;
    }
    setSaving(true);
    try {
      await joinWaitlistRequest({
        firstName: nombre,
        lastName: apellido,
        phone: telefono,
        tipoCorteId,
        barberoId: barberoId || undefined,
        date: fecha,
        franja,
      });
      setJoined(true);
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudo anotarte en la lista de espera.'));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="button-secondary" onClick={() => setOpen(true)}>
        Anotarme en lista de espera
      </button>
    );
  }

  return (
    <div className="wizard-summary-card">
      <p className="text-muted">
        Te avisamos por WhatsApp al {telefono} si se libera un horario el {formatDate(fecha)}.
      </p>
      {error && <p className="form-error">{error}</p>}

      <div className="wizard-slot-group-label">Servicio</div>
      <div className="wizard-slot-grid">
        {tiposCorte.map((tipo) => (
          <button
            key={tipo.id}
            type="button"
            className={`wizard-slot${tipo.id === tipoCorteId ? ' active' : ''}`}
            onClick={() => setTipoCorteId(tipo.id)}
          >
            {tipo.nombre}
          </button>
        ))}
      </div>

      <div className="wizard-slot-group-label">Franja horaria</div>
      <div className="wizard-slot-grid">
        {FRANJA_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`wizard-slot${option.value === franja ? ' active' : ''}`}
            onClick={() => setFranja(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <button type="button" className="button-primary" onClick={handleJoin} disabled={saving}>
        {saving ? 'Anotando...' : 'Anotarme'}
      </button>
    </div>
  );
}
