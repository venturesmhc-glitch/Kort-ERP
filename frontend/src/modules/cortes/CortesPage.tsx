import { METODOS_PAGO, METODO_PAGO_LABELS, type MetodoPago } from '../../lib/metodoPago';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  crearCorteRequest,
  deleteCorteRequest,
  listCortesHistorialRequest,
  listCortesRequest,
} from './cortes.api';
import { uploadPhotoRequest } from '../client-records/clientRecords.api';
import { CorteForm } from './CorteForm';
import { TiposCorteTab } from './TiposCorteTab';
import type { Corte } from './cortes.types';
import type { CorteFormValues } from './cortes.schema';
import {
  aroundTodayRange,
  formatCurrency,
  formatDate,
  todayIso,
  type DateRange,
} from '../../lib/format';
import { useAuth } from '../auth/AuthContext';
import { usePagedList } from '../../lib/usePagedList';
import { ListFooter } from '../../components/ListFooter';
import { EmptyState, ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';
import { useConfirm } from '../../components/confirm/ConfirmProvider';

type CortesTab = 'registro' | 'tipos';

export function CortesPage() {
  const toast = useToast();
  const confirmAction = useConfirm();
  const { user } = useAuth();
  const canDelete = user?.role === 'DEV' || user?.role === 'ENCARGADO';
  const [tab, setTab] = useState<CortesTab>('registro');
  const [rango, setRango] = useState<DateRange>({});
  const historial = usePagedList<Corte>({
    fetchPage: (page, pageSize) => listCortesHistorialRequest(rango, page, pageSize),
    filterKey: JSON.stringify(rango),
    errorMessage: 'No se pudieron cargar los cortes.',
  });
  const cortes = historial.items;
  const [cortesHoy, setCortesHoy] = useState<Corte[]>([]);
  // /admin/cortes?nuevo=1 (Inicio, boton +) abre directo el formulario de corte rapido.
  const [searchParams, setSearchParams] = useSearchParams();
  const [showForm, setShowForm] = useState(searchParams.get('nuevo') === '1');

  useEffect(() => {
    if (searchParams.get('nuevo') === '1') setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Aparte del historial: el resumen de hoy no depende del filtro ni de la tanda.
  async function loadCortesHoy() {
    try {
      const data = await listCortesRequest(aroundTodayRange());
      setCortesHoy(data.filter((c) => c.fecha === todayIso()));
    } catch {
      setCortesHoy([]);
    }
  }

  useEffect(() => {
    loadCortesHoy();
  }, []);

  function refresh() {
    return Promise.all([historial.refresh(), loadCortesHoy()]);
  }

  async function handleCreate(values: CorteFormValues, foto: File | null) {
    const creado = await crearCorteRequest(values);
    setShowForm(false);
    refresh();
    if (foto && creado.clienteId) {
      // El corte ya esta guardado: si la foto falla se avisa, no se pierde el corte.
      try {
        await uploadPhotoRequest(creado.clienteId, foto, { kind: 'AFTER', cutId: creado.id });
      } catch (err) {
        toast.error(toErrorMessage(err, 'El corte se guardo, pero no se pudo subir la foto.'));
      }
    }
  }

  async function handleDelete(id: string) {
    if (
      !(await confirmAction({
        title: 'Eliminar corte',
        message: 'Se borra el registro del corte y su ingreso en Caja.',
        confirmLabel: 'Eliminar',
        danger: true,
      }))
    )
      return;
    try {
      await deleteCorteRequest(id);
      await refresh();
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo eliminar el corte.'));
    }
  }

  // Cobrado hoy por medio de pago (para cuadrar la caja al cerrar el dia).
  const cajaHoy = cortesHoy.reduce<Record<MetodoPago, number>>(
    (acc, c) => ({ ...acc, [c.metodoPago]: acc[c.metodoPago] + c.precio }),
    { CASH: 0, TRANSFER: 0, CARD: 0 }
  );

  return (
    <div>
      <div className="page-header">
        <h1>Cortes</h1>
        {tab === 'registro' && !showForm && (
          <button type="button" onClick={() => setShowForm(true)}>
            Nuevo corte
          </button>
        )}
      </div>

      <div className="tabs">
        <button
          type="button"
          className={tab === 'registro' ? 'tab active' : 'tab'}
          onClick={() => setTab('registro')}
        >
          Registro de cortes
        </button>
        <button
          type="button"
          className={tab === 'tipos' ? 'tab active' : 'tab'}
          onClick={() => setTab('tipos')}
        >
          Tipos de corte
        </button>
      </div>

      {tab === 'tipos' ? (
        <TiposCorteTab />
      ) : (
        <>
          {showForm && <CorteForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />}

          {cortesHoy.length > 0 && (
            <div className="caja-hoy">
              <strong>Hoy</strong>
              {METODOS_PAGO.filter((m) => cajaHoy[m] > 0).map((m) => (
                <span key={m}>
                  {METODO_PAGO_LABELS[m]} {formatCurrency(cajaHoy[m])}
                </span>
              ))}
            </div>
          )}

          <div className="filters-row">
            <label className="filters-field">
              Desde
              <input
                type="date"
                value={rango.desde ?? ''}
                onChange={(e) =>
                  setRango((prev) => ({ ...prev, desde: e.target.value || undefined }))
                }
              />
            </label>
            <label className="filters-field">
              Hasta
              <input
                type="date"
                value={rango.hasta ?? ''}
                onChange={(e) =>
                  setRango((prev) => ({ ...prev, hasta: e.target.value || undefined }))
                }
              />
            </label>
          </div>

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
                      <th>Cliente</th>
                      <th>Barbero</th>
                      <th>Tipo de corte</th>
                      <th>Precio</th>
                      <th>Pago</th>
                      <th>Propina</th>
                      {canDelete && <th></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {cortes.map((corte) => (
                      <tr key={corte.id}>
                        <td className="cell-meta">{formatDate(corte.fecha)}</td>
                        <td className="cell-title">
                          {corte.clienteNombre} {corte.clienteApellido}
                        </td>
                        <td className="cell-meta">{corte.barberoNombre}</td>
                        <td className="cell-meta">{corte.tipoCorteNombre}</td>
                        <td className="cell-value">{formatCurrency(corte.precio)}</td>
                        <td className="cell-meta">{METODO_PAGO_LABELS[corte.metodoPago]}</td>
                        <td
                          className={corte.propina > 0 ? 'cell-meta' : 'cell-meta cell-empty'}
                          data-label="Propina"
                        >
                          {corte.propina > 0 ? formatCurrency(corte.propina) : '-'}
                        </td>
                        {canDelete && (
                          <td className="data-table-actions">
                            <button type="button" onClick={() => handleDelete(corte.id)}>
                              Eliminar
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {cortes.length === 0 && (
                      <tr>
                        <td colSpan={canDelete ? 8 : 7}>
                          <EmptyState
                            message={
                              rango.desde || rango.hasta
                                ? 'No hay cortes en esas fechas.'
                                : 'No hay cortes registrados todavía.'
                            }
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <ListFooter
                shown={cortes.length}
                total={historial.total}
                loading={historial.loadingMore}
                onLoadMore={historial.loadMore}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
