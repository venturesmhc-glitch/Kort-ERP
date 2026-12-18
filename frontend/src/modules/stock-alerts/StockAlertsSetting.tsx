import { useEffect, useState } from 'react';
import { Toggle } from '../../components/Toggle';
import { toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';
import { usePlan } from '../plan/PlanContext';
import {
  getStockAlertSettingsRequest,
  updateStockAlertSettingsRequest,
  type StockAlertSettings,
} from './stockAlerts.api';

// Parametrizados (Plan Integral): avisos por email del stock y hora del resumen diario.
export function StockAlertsSetting() {
  const { isIntegral } = usePlan();
  const toast = useToast();
  const [settings, setSettings] = useState<StockAlertSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isIntegral) return;
    getStockAlertSettingsRequest()
      .then(setSettings)
      .catch(() => setSettings(null));
  }, [isIntegral]);

  if (!isIntegral || !settings) return null;

  async function save(next: StockAlertSettings) {
    setSettings(next);
    setSaving(true);
    try {
      setSettings(await updateStockAlertSettingsRequest(next));
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo guardar la configuración.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="client-form" style={{ marginBottom: '1rem' }}>
      <strong>Alertas de stock (Plan Integral)</strong>
      <p className="text-muted" style={{ margin: 0 }}>
        Los avisos le llegan por email al Encargado. El horario es hora de Argentina.
      </p>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
        <span>Avisar cuando un artículo llega a stock crítico</span>
        <Toggle
          checked={settings.criticalEmailEnabled}
          disabled={saving}
          label="Avisar por email al llegar a stock crítico"
          onChange={(v) => save({ ...settings, criticalEmailEnabled: v })}
        />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
        <span>Resumen diario de stock</span>
        <Toggle
          checked={settings.dailyDigestEnabled}
          disabled={saving}
          label="Enviar resumen diario de stock"
          onChange={(v) => save({ ...settings, dailyDigestEnabled: v })}
        />
      </div>

      {settings.dailyDigestEnabled && (
        <div>
          <label htmlFor="digestTime">Hora del resumen</label>
          <input
            id="digestTime"
            type="time"
            value={settings.dailyDigestTime}
            disabled={saving}
            onChange={(e) => e.target.value && save({ ...settings, dailyDigestTime: e.target.value })}
          />
        </div>
      )}
    </div>
  );
}
