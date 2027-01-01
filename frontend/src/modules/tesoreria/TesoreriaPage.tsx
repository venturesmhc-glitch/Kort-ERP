import { useEffect, useState } from 'react';
import {
  createMovimientoRequest,
  deleteMovimientoRequest,
  getResumenRequest,
  listMovimientosHistorialRequest,
  type ListMovimientosFiltros,
  type TreasurySummary,
} from './tesoreria.api';
import { MovimientoForm } from './MovimientoForm';
import { MOVIMIENTO_SOURCE_LABELS, MOVIMIENTO_TIPO_LABELS, type Movimiento, type MovimientoTipoUI } from './tesoreria.types';
import type { MovimientoFormValues } from './tesoreria.schema';
import { BarChart } from '../../components/BarChart';
import { HorizontalBars } from '../../components/HorizontalBars';
import { formatCurrency, formatDate, todayIso, toLocalIso } from '../../lib/format';
import { EmptyState, ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { ListFooter } from '../../components/ListFooter';
import { usePagedList } from '../../lib/usePagedList';
import { useToast } from '../../components/toast/ToastProvider';
import { useConfirm } from '../../components/confirm/ConfirmProvider';

function inicioDeMes() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

export function TesoreriaPage() {
  const toast = useToast();
  const confirmAction = useConfirm();
  const [showForm, setShowForm] = useState(false);
  const [filtros, setFiltros] = useState<ListMovimientosFiltros>({
    fechaDesde: inicioDeMes(),
    fechaHasta: todayIso(),
  });
  const [filtrosAplicados, setFiltrosAplicados] = useState(filtros);
  const filterKey = JSON.stringify(filtrosAplicados);
  const historial = usePagedList<Movimiento>({
    fetchPage: (page, pageSize) => listMovimientosHistorialRequest(filtrosAplicados, page, pageSize),
    filterKey,
    errorMessage: 'No se pudieron cargar los movimientos.',
  });
  const movimientos = historial.items;
  // Guarda de que filtro es el resumen: nunca se muestran numeros de otro periodo.
  const [resumenCargado, setResumenCargado] = useState<{ key: string; data: TreasurySummary } | null>(null);
  const [resumenVersion, setResumenVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const resumen = resumenCargado?.key === filterKey ? resumenCargado.data : null;

  useEffect(() => {
    let vigente = true;
    setError(null);
    getResumenRequest({ fechaDesde: filtrosAplicados.fechaDesde, fechaHasta: filtrosAplicados.fechaHasta })
      .then((data) => vigente && setResumenCargado({ key: filterKey, data }))
      .catch((err) => vigente && setError(toErrorMessage(err, 'No se pudo cargar el resumen de Caja.')));
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, resumenVersion]);

  function refresh() {
    setResumenVersion((v) => v + 1);
    return historial.refresh();
  }

  async function handleCreate(values: MovimientoFormValues) {
    await createMovimientoRequest(values);
    setShowForm(false);
    await refresh();
  }

  async function handleDelete(id: string) {
    if (!(await confirmAction({ title: 'Eliminar movimiento', message: 'Se borra de Caja y cambia el balance del período.', confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await deleteMovimientoRequest(id);
      await refresh();
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo eliminar el movimiento.'));
    }
  }

  const totals = resumen?.totals;
  const breakeven = resumen?.breakeven;

  return (
    <div>
      <div className="page-header">
        <h1>Tesoreria</h1>
        {!showForm && (
          <button type="button" onClick={() => setShowForm(true)}>
            Nuevo movimiento
          </button>
        )}
      </div>

      {showForm && <MovimientoForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />}

      <div className="client-form" style={{ marginBottom: '1rem' }}>
        <label htmlFor="fechaDesde">Desde</label>
        <input
          id="fechaDesde"
          type="date"
          value={filtros.fechaDesde ?? ''}
          onChange={(e) => setFiltros((prev) => ({ ...prev, fechaDesde: e.target.value || undefined }))}
        />
        <label htmlFor="fechaHasta">Hasta</label>
        <input
          id="fechaHasta"
          type="date"
          value={filtros.fechaHasta ?? ''}
          onChange={(e) => setFiltros((prev) => ({ ...prev, fechaHasta: e.target.value || undefined }))}
        />
        <label htmlFor="tipoFiltro">Tipo</label>
        <select
          id="tipoFiltro"
          value={filtros.tipo ?? ''}
          onChange={(e) =>
            setFiltros((prev) => ({
              ...prev,
              tipo: (e.target.value || undefined) as MovimientoTipoUI | undefined,
            }))
          }
        >
          <option value="">Todos</option>
          {Object.entries(MOVIMIENTO_TIPO_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setFiltrosAplicados(filtros)}>
          Filtrar
        </button>
      </div>

      {error ? (
        <ErrorState message={error} />
      ) : !resumen || !totals || !breakeven ? (
        <PageSkeleton />
      ) : (
        <>
          <div className="stat-row">
            <div className="stat-tile">
              <span className="stat-label">Ingresos</span>
              <span className="stat-value">{formatCurrency(totals.income)}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Costos fijos</span>
              <span className="stat-value">{formatCurrency(totals.fixedCosts)}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Costos variables</span>
              <span className="stat-value">{formatCurrency(totals.variableCosts)}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Resultado</span>
              <span className="stat-value">{formatCurrency(totals.result)}</span>
            </div>
          </div>

          <div className="card">
            <h2>Punto de equilibrio</h2>
            {breakeven.breakevenRevenue !== null ? (
              <p className="text-muted">
                Ingreso mínimo estimado para no estar en pérdida en el período:{' '}
                <strong>{formatCurrency(breakeven.breakevenRevenue)}</strong> (margen de contribución
                aproximado: {((breakeven.contributionMarginRatio ?? 0) * 100).toFixed(1)}%).
              </p>
            ) : (
              <p className="text-muted">
                Con los costos variables cargados en el período, el margen de contribución es nulo o
                negativo - no hay un ingreso objetivo finito. Revisá la carga de costos variables.
              </p>
            )}
            <p className="text-muted">
              Cálculo aproximado sobre los movimientos del período (no hay costo real por
              artículo/corte todavía): asume que el costo variable escala con el ingreso.
              {breakeven.reachedAt
                ? ` El acumulado del período pasó a favor el ${formatDate(breakeven.reachedAt)}.`
                : ' Los ingresos acumulados todavía no superaron a los costos acumulados en este período.'}
            </p>
            <BarChart
              data={[
                { label: 'Ingresos', value: totals.income },
                { label: 'Punto eq.', value: breakeven.breakevenRevenue ?? 0 },
                { label: 'Costos fijos', value: totals.fixedCosts },
                { label: 'Costos var.', value: totals.variableCosts },
              ]}
              formatValue={formatCurrency}
            />
          </div>

          {resumen.categoryBreakdown.length > 0 && (
            <div className="card">
              <h2>Por categoría</h2>
              <HorizontalBars
                data={resumen.categoryBreakdown.map((c) => ({ label: c.categoryName, value: c.total }))}
                formatValue={formatCurrency}
              />
            </div>
          )}
        </>
      )}

      <h2>Histórico de movimientos</h2>
      {historial.loading ? (
        <PageSkeleton />
      ) : historial.error ? (
        <ErrorState message={historial.error} />
      ) : (
        <>
          <div className="table-wrap table-wrap--cards table-wrap--compact">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Tipo</th>
                  <th>Categoría</th>
                  <th>Descripción</th>
                  <th>Origen</th>
                  <th>Monto</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {movimientos.map((m) => (
                  <tr key={m.id}>
                    <td className="cell-meta">{formatDate(toLocalIso(new Date(m.fecha)))}</td>
                    <td className="cell-meta">{MOVIMIENTO_TIPO_LABELS[m.tipoUI]}</td>
                    <td className="cell-title">{m.categoriaNombre}</td>
                    <td className={m.descripcion ? 'cell-meta' : 'cell-meta cell-empty'}>{m.descripcion ?? '-'}</td>
                    <td className="cell-meta">{MOVIMIENTO_SOURCE_LABELS[m.source]}</td>
                    <td className="cell-value">{formatCurrency(m.monto)}</td>
                    <td className={m.source === 'MANUAL' ? 'data-table-actions' : 'data-table-actions cell-empty'}>
                      {m.source === 'MANUAL' && (
                        <button type="button" onClick={() => handleDelete(m.id)}>
                          Eliminar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {movimientos.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState message="No hay movimientos en este período." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <ListFooter
            shown={movimientos.length}
            total={historial.total}
            loading={historial.loadingMore}
            onLoadMore={historial.loadMore}
          />
        </>
      )}
    </div>
  );
}
