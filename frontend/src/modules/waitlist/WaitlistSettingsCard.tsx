import { useEffect, useState, type FormEvent } from 'react';
import { getWaitlistConfigRequest, updateWaitlistConfigRequest, type WaitlistConfig } from './waitlist.api';
import { toErrorMessage } from '../../components/AsyncState';
import { Toggle } from '../../components/Toggle';
import { useToast } from '../../components/toast/ToastProvider';

// Configuracion de la lista de espera (pantalla Lista de espera): activar/desactivar y
// cuantos minutos se le reserva el horario a quien recibe el aviso.
export function WaitlistSettingsCard() {
  const toast = useToast();
  const [config, setConfig] = useState<WaitlistConfig | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getWaitlistConfigRequest()
      .then(setConfig)
      .catch((err) => toast.error(toErrorMessage(err, 'No se pudo cargar la configuración de lista de espera.')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!config) return null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!config) return;
    setSaving(true);
    try {
      setConfig(await updateWaitlistConfigRequest(config));
      toast.success('Lista de espera guardada.');
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo guardar la lista de espera.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="client-form" onSubmit={handleSubmit} style={{ marginBottom: '1.5rem' }}>
      <h2>Lista de espera</h2>
      <p className="text-muted">
        Si no hay horario para el día elegido, el sitio ofrece anotarse. Al liberarse un turno se avisa por WhatsApp al
        primero compatible.
      </p>
      <label htmlFor="waitlistEnabled">Activar lista de espera</label>
      <Toggle
        checked={config.enabled}
        onChange={(enabled) => setConfig({ ...config, enabled })}
        label="Activar lista de espera"
      />
      <label htmlFor="waitlistMinutes">Minutos para reservar antes de pasar al siguiente</label>
      <input
        id="waitlistMinutes"
        type="number"
        min={5}
        max={1440}
        step={5}
        value={config.offerMinutes}
        onChange={(e) => setConfig({ ...config, offerMinutes: Number(e.target.value) })}
      />
      <div className="client-form-actions">
        <button type="submit" disabled={saving}>
          {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}
