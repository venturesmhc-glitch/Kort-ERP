import { useCallback, useEffect, useState } from 'react';
import {
  closeLiquidationRequest,
  exportLiquidationRequest,
  getLiquidationRequest,
  type LiquidationView,
} from './comisiones.api';
import { EmptyState, ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';
import { useConfirm } from '../../components/confirm/ConfirmProvider';
import { formatCurrency, formatDate, shiftIso, todayIso } from '../../lib/format';

interface LiquidacionTabProps {
  /** Encargado/Dev: pueden marcar como pagado. El Barbero solo mira lo suyo. */
  canClose: boolean;
}

export function LiquidacionTab({ canClose }: LiquidacionTabProps) {
  const toast = useToast();
  const confirmAction = useConfirm();
  const [desde, setDesde] = useState(() => shiftIso(todayIso(), -14));
  const [hasta, setHasta] = useState(todayIso);
  const [view, setView] = useState<LiquidationView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!desde || !hasta || desde > hasta) {
      setError('Revisá el período: "desde" no puede ser posterior a "hasta".');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setView(await getLiquidationRequest({ desde, hasta }));
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudo cargar la liquidación.'));
    } finally {
      setLoading(false);
    }
  }, [desde, hasta]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleClose(barberoId: string, nombre: string, total: number) {
    const ok = await confirmAction({
      title: 'Marcar como pagado',
      message: `¿Marcar como pagado a ${nombre} (${formatCurrency(total)})? Se registra un egreso en Caja y la liquidación queda cerrada.`,
      confirmLabel: 'Marcar como pagado',
    });
    if (!ok) return;
    setClosing(barberoId);
    try {
      await closeLiquidationRequest({ barberoId, desde, hasta });
      toast.success('Liquidación marcada como pagada.');
      await load();
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo cerrar la liquidación.'));
    } finally {
      setClosing(null);
    }
  }

  async function handleExport(format: 'xlsx' | 'pdf') {
    try {
      await exportLiquidationRequest({ desde, hasta }, format);
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo exportar.'));
    }
  }

  const pending = view?.pending.filter((r) => r.servicesCount > 0 || r.productsCount > 0) ?? [];

  return (
    <div>
      <div className="client-form" style={{ marginBottom: '1rem' }}>
        <label htmlFor="liq-desde">Desde</label>
        <input id="liq-desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        <label htmlFor="liq-hasta">Hasta</label>
        <input id="liq-hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        <div className="client-form-actions">
          <button type="button" onClick={() => handleExport('xlsx')} disabled={loading || !!error}>
            Exportar Excel
          </button>
          <button type="button" onClick={() => handleExport('pdf')} disabled={loading || !!error}>
            Exportar PDF
          </button>
        </div>
      </div>

      {loading ? (
        <PageSkeleton />
      ) : error ? (
        <ErrorState message={error} />
      ) : view ? (
        <>
          {!view.reconciliation.matches && (
            <p className="form-error" role="alert">
              Los cortes del período suman {formatCurrency(view.reconciliation.cortesTotal)} pero Caja registra{' '}
              {formatCurrency(view.reconciliation.cajaCortesTotal)} por esos mismos cortes. Revisá Cortes y Caja antes de
              pagar.
            </p>
          )}
          <p className="text-muted">
            Las comisiones se calculan sobre el precio cobrado (ya con descuentos o cupones). La propina va entera al
            barbero y no suma a la comisión ni a Caja.
          </p>

          <h2>Pendiente de liquidar</h2>
          <div className="table-wrap table-wrap--cards">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Barbero</th>
                  <th>Servicios</th>
                  <th>Facturado</th>
                  <th>Comisión servicios</th>
                  <th>Comisión productos</th>
                  <th>Propinas</th>
                  <th>Total a pagar</th>
                  {canClose && <th></th>}
                </tr>
              </thead>
              <tbody>
                {pending.map((row) => (
                  <tr key={row.barberoId}>
                    <td data-label="Barbero">
                      {row.barberoNombre}
                      {!row.ratesConfigured && (
                        <span className="text-muted"> (sin comisión configurada)</span>
                      )}
                    </td>
                    <td data-label="Servicios">{row.servicesCount}</td>
                    <td data-label="Facturado">{formatCurrency(row.servicesTotal)}</td>
                    <td data-label="Comisión servicios">{formatCurrency(row.servicesCommission)}</td>
                    <td data-label="Comisión productos">{formatCurrency(row.productsCommission)}</td>
                    <td data-label="Propinas">{formatCurrency(row.tipsTotal)}</td>
                    <td data-label="Total a pagar">
                      <strong>{formatCurrency(row.totalToPay)}</strong>
                    </td>
                    {canClose && (
                      <td className="data-table-actions" data-label="">
                        <button
                          type="button"
                          disabled={closing === row.barberoId}
                          onClick={() => handleClose(row.barberoId, row.barberoNombre, row.totalToPay)}
                        >
                          {closing === row.barberoId ? 'Cerrando...' : 'Marcar como pagado'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {pending.length === 0 && (
                  <tr>
                    <td colSpan={canClose ? 8 : 7} data-label="">
                      <EmptyState message="No hay nada pendiente de liquidar en este período." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <h2>Liquidaciones pagadas del período</h2>
          <div className="table-wrap table-wrap--cards">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Barbero</th>
                  <th>Período liquidado</th>
                  <th>Servicios</th>
                  <th>Comisión</th>
                  <th>Propinas</th>
                  <th>Total pagado</th>
                  <th>Pagada el</th>
                </tr>
              </thead>
              <tbody>
                {view.closed.map((l) => (
                  <tr key={l.id}>
                    <td data-label="Barbero">{l.barberoNombre}</td>
                    <td data-label="Período liquidado">
                      {formatDate(l.periodFrom)} a {formatDate(l.periodTo)}
                    </td>
                    <td data-label="Servicios">{l.servicesCount}</td>
                    <td data-label="Comisión">{formatCurrency(l.servicesCommission + l.productsCommission)}</td>
                    <td data-label="Propinas">{formatCurrency(l.tipsTotal)}</td>
                    <td data-label="Total pagado">
                      <strong>{formatCurrency(l.totalToPay)}</strong>
                    </td>
                    <td data-label="Pagada el">{formatDate(l.paidAt.slice(0, 10))}</td>
                  </tr>
                ))}
                {view.closed.length === 0 && (
                  <tr>
                    <td colSpan={7} data-label="">
                      <EmptyState message="Todavía no hay liquidaciones pagadas en este período." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
