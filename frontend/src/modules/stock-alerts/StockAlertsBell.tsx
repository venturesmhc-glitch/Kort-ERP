import { useCallback, useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { IconStockAlert } from '../../components/icons/NavIcons';
import { toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';
import { useAuth } from '../auth/AuthContext';
import { usePlan } from '../plan/PlanContext';
import {
  createDraftOrderRequest,
  daysRemainingLabel,
  getStockAlertsRequest,
  type StockAlerts,
} from './stockAlerts.api';

const POLL_MS = 2 * 60 * 1000;

// Centro de alertas de stock (Plan Integral, Dev/Encargado): icono con contador
// y lista de articulos en minimo o critico con acceso a su orden de compra.
export function StockAlertsBell() {
  const { user } = useAuth();
  const { isIntegral } = usePlan();
  const toast = useToast();
  const navigate = useNavigate();
  const enabled = isIntegral && (user?.role === 'DEV' || user?.role === 'ENCARGADO');
  const [alerts, setAlerts] = useState<StockAlerts | null>(null);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setAlerts(await getStockAlertsRequest());
    } catch {
      // El contador es informativo: un fallo puntual no molesta al usuario.
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [enabled, load]);

  if (!enabled) return null;

  async function handleCreate(articleId: string) {
    setCreating(articleId);
    try {
      const { orderId } = await createDraftOrderRequest(articleId);
      setOpen(false);
      navigate(orderId ? `/admin/ordenes-compra/${orderId}` : '/admin/ordenes-compra');
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo crear la orden de compra.'));
    } finally {
      setCreating(null);
      load();
    }
  }

  const count = alerts?.total ?? 0;

  return (
    <div className="notification-bell-wrap">
      <button
        type="button"
        className="button-secondary notification-bell-trigger"
        onClick={() => {
          setOpen((prev) => !prev);
          load();
        }}
        aria-expanded={open}
        aria-label={`Alertas de stock${count ? `: ${count}` : ''}`}
      >
        <IconStockAlert />
        {count > 0 && (
          <span className="notification-badge" style={alerts && alerts.critical === 0 ? { background: '#d9a400' } : undefined}>
            {count}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="notification-panel-backdrop" onClick={() => setOpen(false)} />
          <div className="notification-panel" role="dialog" aria-label="Alertas de stock">
            <div className="notification-panel-header">
              Alertas de stock
              {alerts && alerts.total > 0 && (
                <span className="text-muted">
                  {' '}
                  · {alerts.critical} critico{alerts.critical === 1 ? '' : 's'}, {alerts.low} en minimo
                </span>
              )}
            </div>
            {!alerts || alerts.items.length === 0 ? (
              <p className="notification-panel-empty text-muted">Todo el stock está en orden.</p>
            ) : (
              <ul className="notification-panel-list">
                {alerts.items.map((item) => (
                  <li key={item.id} className={`notification-item notification-item-${item.level === 'critico' ? 'alta' : 'media'}`}>
                    <span className="notification-item-message">
                      <strong>{item.name}</strong>
                      <br />
                      Quedan {item.stock} · {item.level === 'critico' ? 'critico' : 'en minimo'} ·{' '}
                      {daysRemainingLabel(item.daysRemaining)}
                    </span>
                    <span className="notification-item-date">
                      {item.draftOrderId ? (
                        <NavLink to={`/admin/ordenes-compra/${item.draftOrderId}`} onClick={() => setOpen(false)}>
                          Ver orden de compra
                        </NavLink>
                      ) : item.supplierName ? (
                        <button
                          type="button"
                          className="client-picker-link"
                          disabled={creating === item.id}
                          onClick={() => handleCreate(item.id)}
                        >
                          {creating === item.id ? 'Creando...' : `Crear orden (${item.supplierName})`}
                        </button>
                      ) : (
                        <NavLink to="/admin/proveedores" onClick={() => setOpen(false)}>
                          Cargar proveedor
                        </NavLink>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
