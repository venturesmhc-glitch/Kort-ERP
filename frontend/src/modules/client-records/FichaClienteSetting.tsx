import { useEffect, useState } from 'react';
import { getRecordSettingsRequest, updateRecordSettingsRequest } from './clientRecords.api';
import { Toggle } from '../../components/Toggle';
import { toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';

// Datos del negocio: activa por negocio la seccion "Estetica" de la ficha de
// cliente (antecedentes y consentimientos). Viene desactivada.
export function FichaClienteSetting() {
  const toast = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getRecordSettingsRequest()
      .then((s) => setEnabled(s.aestheticEnabled))
      .catch(() => setEnabled(null));
  }, []);

  if (enabled === null) return null;

  async function handleChange(next: boolean) {
    setSaving(true);
    try {
      const saved = await updateRecordSettingsRequest(next);
      setEnabled(saved.aestheticEnabled);
      toast.success(saved.aestheticEnabled ? 'Seccion Estetica activada.' : 'Seccion Estetica desactivada.');
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo guardar el cambio.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="client-form" style={{ marginBottom: '1rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
        <div>
          <strong>Ficha de cliente: seccion Estetica</strong>
          <p className="text-muted" style={{ margin: 0 }}>
            Agrega a la ficha antecedentes (alergias, tratamientos previos, contraindicaciones) y consentimientos
            firmados. Son datos de salud: solo los ven el Encargado, el Dev y el profesional que atendio al cliente.
            Al desactivarla no se borra nada.
          </p>
        </div>
        <Toggle checked={enabled} onChange={handleChange} disabled={saving} label="Activar seccion Estetica" />
      </div>
    </div>
  );
}
