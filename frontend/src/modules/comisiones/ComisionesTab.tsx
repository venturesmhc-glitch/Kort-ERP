import { useEffect, useState } from 'react';
import {
  listCommissionSettingsRequest,
  updateCommissionSettingsRequest,
  type CommissionException,
  type CommissionSetting,
} from './comisiones.api';
import { listActiveCatalogItemsRequest } from '../catalogs/catalogs.api';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';

interface BarberoCardProps {
  setting: CommissionSetting;
  tiposCorte: CatalogItem[];
  onSaved: (setting: CommissionSetting) => void;
}

function BarberoCard({ setting, tiposCorte, onSaved }: BarberoCardProps) {
  const toast = useToast();
  const [servicePercent, setServicePercent] = useState(setting.servicePercent);
  const [productPercent, setProductPercent] = useState(setting.productPercent);
  const [exceptions, setExceptions] = useState<CommissionException[]>(setting.exceptions);
  const [saving, setSaving] = useState(false);

  const available = tiposCorte.filter((t) => !exceptions.some((e) => e.tipoCorteId === t.id));

  async function handleSave() {
    setSaving(true);
    try {
      const saved = await updateCommissionSettingsRequest(setting.barberoId, {
        servicePercent,
        productPercent,
        exceptions: exceptions.map((e) => ({ tipoCorteId: e.tipoCorteId, percent: e.percent })),
      });
      onSaved(saved);
      toast.success(`Comisión de ${setting.nombre} guardada.`);
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo guardar la comisión.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="client-form" style={{ marginBottom: '1.5rem' }}>
      <h2>{setting.nombre}</h2>
      {!setting.configured && <p className="text-muted">Sin comisión configurada: hoy se le liquida 0 % (solo propinas).</p>}

      <label htmlFor={`svc-${setting.barberoId}`}>Comisión general sobre servicios (%)</label>
      <input
        id={`svc-${setting.barberoId}`}
        type="number"
        min={0}
        max={100}
        step={0.5}
        value={servicePercent}
        onChange={(e) => setServicePercent(Number(e.target.value))}
      />

      <label htmlFor={`prod-${setting.barberoId}`}>Comisión sobre venta de productos del POS (%)</label>
      <input
        id={`prod-${setting.barberoId}`}
        type="number"
        min={0}
        max={100}
        step={0.5}
        value={productPercent}
        onChange={(e) => setProductPercent(Number(e.target.value))}
      />

      <h3>Excepciones por servicio</h3>
      {exceptions.map((exception) => (
        <div key={exception.tipoCorteId} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.5rem' }}>
          <span style={{ flex: 1 }}>{exception.tipoCorteNombre}</span>
          <input
            type="number"
            aria-label={`Porcentaje para ${exception.tipoCorteNombre}`}
            min={0}
            max={100}
            step={0.5}
            value={exception.percent}
            onChange={(e) =>
              setExceptions((prev) =>
                prev.map((x) => (x.tipoCorteId === exception.tipoCorteId ? { ...x, percent: Number(e.target.value) } : x))
              )
            }
          />
          <button type="button" onClick={() => setExceptions((prev) => prev.filter((x) => x.tipoCorteId !== exception.tipoCorteId))}>
            Quitar
          </button>
        </div>
      ))}
      {available.length > 0 && (
        <select
          aria-label="Agregar excepción por servicio"
          value=""
          onChange={(e) => {
            const tipo = tiposCorte.find((t) => t.id === e.target.value);
            if (tipo) {
              setExceptions((prev) => [...prev, { tipoCorteId: tipo.id, tipoCorteNombre: tipo.nombre, percent: servicePercent }]);
            }
          }}
        >
          <option value="">Agregar excepción para un servicio…</option>
          {available.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
      )}

      <div className="client-form-actions">
        <button type="button" onClick={handleSave} disabled={saving}>
          {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </div>
  );
}

// Porcentajes por barbero (solo Encargado/Dev). Un cambio aplica a lo que se
// liquide de ahora en adelante: las liquidaciones ya pagadas no se recalculan.
export function ComisionesTab() {
  const [settings, setSettings] = useState<CommissionSetting[]>([]);
  const [tiposCorte, setTiposCorte] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([listCommissionSettingsRequest(), listActiveCatalogItemsRequest('tipos-corte')])
      .then(([s, t]) => {
        setSettings(s);
        setTiposCorte(t);
      })
      .catch((err) => setError(toErrorMessage(err, 'No se pudieron cargar las comisiones.')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageSkeleton />;
  if (error) return <ErrorState message={error} />;

  return (
    <div>
      <p className="text-muted">
        Los cambios aplican a lo que se liquide de ahora en adelante; las liquidaciones ya pagadas no se recalculan.
      </p>
      {settings.map((setting) => (
        <BarberoCard
          key={`${setting.barberoId}-${setting.servicePercent}-${setting.productPercent}-${setting.exceptions.length}`}
          setting={setting}
          tiposCorte={tiposCorte}
          onSaved={(saved) => setSettings((prev) => prev.map((s) => (s.barberoId === saved.barberoId ? saved : s)))}
        />
      ))}
      {settings.length === 0 && <p className="text-muted">No hay barberos activos cargados.</p>}
    </div>
  );
}
