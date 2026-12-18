import { useState } from 'react';
import { ComisionesTab } from './ComisionesTab';
import { LiquidacionTab } from './LiquidacionTab';
import { useAuth } from '../auth/AuthContext';

type Tab = 'liquidacion' | 'comisiones';

// Liquidación de comisiones. Encargado/Dev ven a todos, pagan y editan
// porcentajes; el Barbero ve solo su propia liquidación (el backend fuerza su id).
export function LiquidacionPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'DEV' || user?.role === 'ENCARGADO';
  const [tab, setTab] = useState<Tab>('liquidacion');

  return (
    <div>
      <div className="page-header">
        <h1>Liquidación</h1>
      </div>

      {canManage && (
        <div className="tabs">
          <button type="button" className={tab === 'liquidacion' ? 'tab active' : 'tab'} onClick={() => setTab('liquidacion')}>
            Liquidación
          </button>
          <button type="button" className={tab === 'comisiones' ? 'tab active' : 'tab'} onClick={() => setTab('comisiones')}>
            Comisiones
          </button>
        </div>
      )}

      {canManage && tab === 'comisiones' ? <ComisionesTab /> : <LiquidacionTab canClose={canManage} />}
    </div>
  );
}
