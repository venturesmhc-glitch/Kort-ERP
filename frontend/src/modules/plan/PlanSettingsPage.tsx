import { useState } from 'react';
import { usePlan } from './PlanContext';
import { updateSettingsRequest } from './plan.api';
import { useToast } from '../../components/toast/ToastProvider';
import { getErrorMessage } from '../../lib/apiErrors';
import { PageSkeleton } from '../../components/AsyncState';
import type { Plan } from './plan.types';

export function PlanSettingsPage() {
  const { plan, loading, refreshPlan } = usePlan();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  async function handleChange(nextPlan: Plan) {
    if (nextPlan === plan) return;
    setSaving(true);
    try {
      await updateSettingsRequest(nextPlan);
      await refreshPlan();
      toast.success(`Plan actualizado a ${nextPlan === 'INTEGRAL' ? 'Integral' : 'Básico'}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'No se pudo actualizar el plan'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Plan</h1>
      </div>
      <p className="text-muted">
        Definir el plan de esta instalación. El Plan Integral habilita Proveedores, Órdenes de
        compra automáticas y Reportes/exportacion para todos los usuarios.
      </p>

      {loading ? (
        <PageSkeleton />
      ) : (
        <div className="card-grid">
          <button
            type="button"
            className={`card plan-option ${plan === 'BASICO' ? 'plan-option-active' : ''}`}
            disabled={saving}
            onClick={() => handleChange('BASICO')}
          >
            <h2>Plan Básico</h2>
            <p className="text-muted">Turnos, clientes, ventas, cortes, empleados y caja.</p>
          </button>

          <button
            type="button"
            className={`card plan-option ${plan === 'INTEGRAL' ? 'plan-option-active' : ''}`}
            disabled={saving}
            onClick={() => handleChange('INTEGRAL')}
          >
            <h2>Plan Integral</h2>
            <p className="text-muted">
              Todo lo del Plan Básico, más alertas de stock avanzadas (centro de alertas con acceso a la
              orden de compra, aviso por email al llegar a stock crítico con resumen diario, y días de
              stock restante por artículo), proveedores, órdenes de compra automáticas y
              reportes/exportacion.
            </p>
          </button>
        </div>
      )}
    </div>
  );
}
