import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getClientRequest } from '../clients/clients.api';
import type { Client } from '../clients/clients.types';
import { getCapabilitiesRequest, type ClientCapabilities } from './clientRecords.api';
import { DatosTab } from './DatosTab';
import { EsteticaTab } from './EsteticaTab';
import { HistorialTab } from './HistorialTab';
import { NotasFotosTab } from './NotasFotosTab';
import { ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';

type Tab = 'datos' | 'historial' | 'notas' | 'estetica';

// Detalle de cliente con pestanas: Datos, Historial, Notas y fotos y, si el
// negocio la activo y el usuario tiene acceso, Estetica.
export function ClientDetailPage() {
  const { id = '' } = useParams();
  const [client, setClient] = useState<(Client & { email?: string | null }) | null>(null);
  const [capabilities, setCapabilities] = useState<ClientCapabilities | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('datos');

  useEffect(() => {
    setClient(null);
    setError(null);
    Promise.all([getClientRequest(id), getCapabilitiesRequest(id)])
      .then(([c, caps]) => {
        setClient(c);
        setCapabilities(caps);
      })
      .catch((err) => setError(toErrorMessage(err, 'No se pudo cargar el cliente.')));
  }, [id]);

  if (error) return <ErrorState message={error} />;
  if (!client || !capabilities) return <PageSkeleton />;

  const tabs: { key: Tab; label: string }[] = [
    { key: 'datos', label: 'Datos' },
    { key: 'historial', label: 'Historial' },
    { key: 'notas', label: 'Notas y fotos' },
    ...(capabilities.canViewAesthetic ? [{ key: 'estetica' as const, label: 'Estética' }] : []),
  ];

  return (
    <div>
      <div className="page-header">
        <h1>
          {client.firstName} {client.lastName}
        </h1>
        <Link className="button-secondary" to="/admin/clientes">
          Volver a Clientes
        </Link>
      </div>

      <div className="tabs">
        {tabs.map((t) => (
          <button key={t.key} type="button" className={tab === t.key ? 'tab active' : 'tab'} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'datos' && <DatosTab client={client} />}
      {tab === 'historial' && <HistorialTab clientId={client.id} />}
      {tab === 'notas' && <NotasFotosTab clientId={client.id} />}
      {tab === 'estetica' && capabilities.canViewAesthetic && <EsteticaTab clientId={client.id} />}
    </div>
  );
}
