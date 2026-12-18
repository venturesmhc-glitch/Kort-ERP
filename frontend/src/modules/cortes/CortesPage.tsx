import { METODOS_PAGO, METODO_PAGO_LABELS, type MetodoPago } from '../../lib/metodoPago';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { crearCorteRequest, deleteCorteRequest, listCortesRequest } from './cortes.api';
import { uploadPhotoRequest } from '../client-records/clientRecords.api';
import { CorteForm } from './CorteForm';
import { TiposCorteTab } from './TiposCorteTab';
import type { Corte } from './cortes.types';
import type { CorteFormValues } from './cortes.schema';
import { formatCurrency, formatDate, todayIso } from '../../lib/format';
import { useAuth } from '../auth/AuthContext';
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
  const [cortes, setCortes] = useState<Corte[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // /admin/cortes?nuevo=1 (Inicio, boton +) abre directo el formulario de corte rapido.
  const [searchParams, setSearchParams] = useSearchParams();
  const [showForm, setShowForm] = useState(searchParams.get('nuevo') === '1');

  useEffect(() => {
    if (searchParams.get('nuevo') === '1') setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadCortes() {
    setLoading(true);
    setError(null);
    try {
      const data = await listCortesRequest();
      setCortes([...data].reverse());
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudieron cargar los cortes.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCortes();
  }, []);

  // El POST devuelve el corte creado: se suma a la lista sin volver a pedir
  // todo ni mostrar el skeleton.
  async function handleCreate(values: CorteFormValues, foto: File | null) {
    const creado = await crearCorteRequest(values);
    setCortes((prev) => [...prev, creado]);
    setShowForm(false);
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
    if (!(await confirmAction({ title: 'Eliminar corte', message: 'Se borra el registro del corte y su ingreso en Caja.', confirmLabel: 'Eliminar', danger: true }))) return;
    const previo = cortes.find((c) => c.id === id);
    setCortes((prev) => prev.filter((c) => c.id !== id));
    try {
      await deleteCorteRequest(id);
    } catch (err) {
      if (previo) setCortes((prev) => [...prev, previo]);
      toast.error(toErrorMessage(err, 'No se pudo eliminar el corte.'));
    }
  }

  // Cobrado hoy por medio de pago (para cuadrar la caja al cerrar el dia).
  const hoy = todayIso();
  const cajaHoy = cortes.some((c) => c.fecha === hoy)
    ? cortes
        .filter((c) => c.fecha === hoy)
        .reduce<Record<MetodoPago, number>>(
          (acc, c) => ({ ...acc, [c.metodoPago]: acc[c.metodoPago] + c.precio }),
          { CASH: 0, TRANSFER: 0, CARD: 0 }
        )
    : null;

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
        <button type="button" className={tab === 'tipos' ? 'tab active' : 'tab'} onClick={() => setTab('tipos')}>
          Tipos de corte
        </button>
      </div>

      {tab === 'tipos' ? (
        <TiposCorteTab />
      ) : (
        <>
          {showForm && <CorteForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />}

          {cajaHoy && (
            <div className="caja-hoy">
              <strong>Hoy</strong>
              {METODOS_PAGO.filter((m) => cajaHoy[m] > 0).map((m) => (
                <span key={m}>
                  {METODO_PAGO_LABELS[m]} {formatCurrency(cajaHoy[m])}
                </span>
              ))}
            </div>
          )}

          {loading ? (
            <PageSkeleton />
          ) : error ? (
            <ErrorState message={error} />
          ) : (
            <div className="table-wrap">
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
                      <td>{formatDate(corte.fecha)}</td>
                      <td>
                        {corte.clienteNombre} {corte.clienteApellido}
                      </td>
                      <td>{corte.barberoNombre}</td>
                      <td>{corte.tipoCorteNombre}</td>
                      <td>{formatCurrency(corte.precio)}</td>
                      <td>{METODO_PAGO_LABELS[corte.metodoPago]}</td>
                      <td>{corte.propina > 0 ? formatCurrency(corte.propina) : '-'}</td>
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
                        <EmptyState message="No hay cortes registrados todavía." />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
