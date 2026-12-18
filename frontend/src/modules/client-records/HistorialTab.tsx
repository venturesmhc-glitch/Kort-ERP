import { useEffect, useState } from 'react';
import { listClientVisitsRequest, type ClientVisit } from '../clients/clients.api';
import { EmptyState, ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { formatCurrency, formatDate } from '../../lib/format';

// Historial de visitas (cortes): lo que ya existia, con la nota del servicio.
export function HistorialTab({ clientId }: { clientId: string }) {
  const [visits, setVisits] = useState<ClientVisit[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listClientVisitsRequest(clientId, 20)
      .then(setVisits)
      .catch((err) => setError(toErrorMessage(err, 'No se pudo cargar el historial.')));
  }, [clientId]);

  if (error) return <ErrorState message={error} />;
  if (!visits) return <PageSkeleton />;
  if (visits.length === 0) return <EmptyState message="Este cliente todavia no tiene visitas." />;

  return (
    <div className="table-wrap table-wrap--cards">
      <table className="data-table">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Servicio</th>
            <th>Barbero</th>
            <th>Precio</th>
            <th>Nota</th>
          </tr>
        </thead>
        <tbody>
          {visits.map((visit) => (
            <tr key={visit.id}>
              <td data-label="Fecha">{formatDate(visit.fecha.slice(0, 10))}</td>
              <td data-label="Servicio">{visit.tipoCorteNombre}</td>
              <td data-label="Barbero">{visit.barberoNombre}</td>
              <td data-label="Precio">{formatCurrency(visit.precio)}</td>
              <td data-label="Nota">{visit.nota || '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
