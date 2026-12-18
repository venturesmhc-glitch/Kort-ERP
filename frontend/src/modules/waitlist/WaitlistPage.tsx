import { useEffect, useState } from 'react';
import { deleteWaitlistRequest, franjaLabel, listWaitlistRequest, type WaitlistEntry } from './waitlist.api';
import { EmptyState, ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { StatusBadge, type StatusTone } from '../../components/StatusBadge';
import { useToast } from '../../components/toast/ToastProvider';
import { formatDate } from '../../lib/format';
import { WaitlistSettingsCard } from './WaitlistSettingsCard';

const STATUS: Record<WaitlistEntry['status'], { label: string; tone: StatusTone }> = {
  WAITING: { label: 'Esperando', tone: 'warning' },
  NOTIFIED: { label: 'Avisado', tone: 'success' },
  BOOKED: { label: 'Reservó', tone: 'success' },
  EXPIRED: { label: 'No reservó a tiempo', tone: 'muted' },
};

function formatDateTime(iso: string | null) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function WaitlistPage() {
  const toast = useToast();
  const [entries, setEntries] = useState<WaitlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setEntries(await listWaitlistRequest());
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudo cargar la lista de espera.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleDelete(entry: WaitlistEntry) {
    if (!confirm(`¿Quitar a ${entry.firstName} ${entry.lastName} de la lista de espera?`)) return;
    try {
      await deleteWaitlistRequest(entry.id);
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo quitar de la lista.'));
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Lista de espera</h1>
      </div>
      <p className="text-muted">
        Clientes que no encontraron horario en el sitio. Cuando se libera un turno compatible, se avisa por WhatsApp al
        primero de la lista. Se activa y configura acá abajo.
      </p>

      <WaitlistSettingsCard />

      {loading ? (
        <PageSkeleton />
      ) : error ? (
        <ErrorState message={error} />
      ) : (
        <div className="table-wrap table-wrap--cards">
          <table className="data-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Teléfono</th>
                <th>Servicio</th>
                <th>Profesional</th>
                <th>Día</th>
                <th>Franja</th>
                <th>Estado</th>
                <th>Avisado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const status = STATUS[entry.status];
                return (
                  <tr key={entry.id}>
                    <td data-label="Cliente">
                      {entry.firstName} {entry.lastName}
                    </td>
                    <td data-label="Teléfono">{entry.phone}</td>
                    <td data-label="Servicio">{entry.tipoCorte.name}</td>
                    <td data-label="Profesional">
                      {entry.barbero ? `${entry.barbero.firstName} ${entry.barbero.lastName}` : 'Cualquiera'}
                    </td>
                    <td data-label="Día">{formatDate(entry.date)}</td>
                    <td data-label="Franja">{franjaLabel(entry)}</td>
                    <td data-label="Estado">
                      <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                    </td>
                    <td data-label="Avisado">
                      {entry.notifiedAt
                        ? `${formatDateTime(entry.notifiedAt)} (turno ${formatDateTime(entry.offeredScheduledAt)})`
                        : '-'}
                    </td>
                    <td className="data-table-actions" data-label="">
                      <button type="button" onClick={() => handleDelete(entry)}>
                        Quitar
                      </button>
                    </td>
                  </tr>
                );
              })}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={9} data-label="">
                    <EmptyState message="Nadie en lista de espera por ahora." />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
