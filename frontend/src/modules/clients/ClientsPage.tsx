import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createClientRequest,
  deleteClientRequest,
  listClientsRequest,
  updateClientRequest,
} from './clients.api';
import { ClientForm } from './ClientForm';
import type { Client } from './clients.types';
import type { ClientFormValues } from './clients.schema';
import { EmptyState, ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';
import { useAuth } from '../auth/AuthContext';
import { redeemLoyaltyPointsRequest } from '../loyalty/loyalty.api';
import { getErrorMessage } from '../../lib/apiErrors';
import { useBusinessSettings } from '../business-settings/BusinessSettingsContext';
import { diffDaysIso, todayIso } from '../../lib/format';
import { whatsappLink } from '../../lib/whatsapp';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { usePagedList } from '../../lib/usePagedList';
import { ListFooter } from '../../components/ListFooter';
import { useConfirm } from '../../components/confirm/ConfirmProvider';

// Un cliente de corte cada ~3-4 semanas se considera "perdido" pasado el mes.
const DIAS_SIN_VENIR = 30;

function haceCuanto(lastVisitAt?: string | null): string {
  if (!lastVisitAt) return 'Sin visitas';
  const d = new Date(lastVisitAt);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dias = diffDaysIso(todayIso(), iso);
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias < 60) return `Hace ${dias} días`;
  return `Hace ${Math.round(dias / 30)} meses`;
}

export function ClientsPage() {
  const toast = useToast();
  const confirmAction = useConfirm();
  const { user } = useAuth();
  const canDelete = user?.role === 'DEV' || user?.role === 'ENCARGADO';
  const canRedeem = user?.role === 'DEV' || user?.role === 'ENCARGADO';
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim());
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [soloSinVenir, setSoloSinVenir] = useState(false);
  const { settings } = useBusinessSettings();

  const {
    items: clients,
    total,
    loading,
    loadingMore,
    error,
    refresh,
    loadMore,
  } = usePagedList<Client>({
    fetchPage: (page, pageSize) =>
      listClientsRequest({
        page,
        pageSize,
        q,
        inactiveDays: soloSinVenir ? DIAS_SIN_VENIR : undefined,
      }),
    filterKey: JSON.stringify([q, soloSinVenir]),
    errorMessage: 'No se pudieron cargar los clientes.',
  });

  async function handleCreate(values: ClientFormValues) {
    await createClientRequest(values);
    setShowForm(false);
    await refresh();
  }

  async function handleUpdate(values: ClientFormValues) {
    if (!editingClient) return;
    await updateClientRequest(editingClient.id, values);
    setEditingClient(null);
    await refresh();
  }

  async function handleDelete(id: string) {
    if (
      !(await confirmAction({
        title: 'Eliminar cliente',
        message:
          'Se borra la ficha del cliente. Si tiene turnos, cortes o ventas, no se va a poder eliminar.',
        confirmLabel: 'Eliminar',
        danger: true,
      }))
    )
      return;
    try {
      await deleteClientRequest(id);
      await refresh();
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo eliminar el cliente.'));
    }
  }

  async function handleRedeem(client: Client) {
    const input = window.prompt(
      `${client.firstName} ${client.lastName} tiene ${client.loyaltyPoints} puntos. ¿Cuántos querés canjear?`,
      String(client.loyaltyPoints)
    );
    if (!input) return;
    const points = Number(input);
    if (!Number.isInteger(points) || points <= 0) {
      toast.error('Ingresa una cantidad de puntos valida');
      return;
    }
    try {
      const discount = await redeemLoyaltyPointsRequest(client.id, points);
      toast.success(`Cupon generado: ${discount.code} ($${discount.value} de descuento)`);
      await refresh();
    } catch (err) {
      toast.error(getErrorMessage(err, 'No se pudo canjear los puntos'));
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Clientes</h1>
        {!showForm && !editingClient && (
          <button type="button" onClick={() => setShowForm(true)}>
            Nuevo cliente
          </button>
        )}
      </div>

      {showForm && <ClientForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />}

      {editingClient && (
        <ClientForm
          initialValues={{
            firstName: editingClient.firstName,
            lastName: editingClient.lastName,
            phone: editingClient.phone,
          }}
          onSubmit={handleUpdate}
          onCancel={() => setEditingClient(null)}
        />
      )}

      <input
        type="search"
        className="clients-search"
        aria-label="Buscar clientes"
        placeholder="Buscar por nombre o teléfono"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="quick-chips" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`quick-chip${soloSinVenir ? '' : ' active'}`}
          onClick={() => setSoloSinVenir(false)}
        >
          Todos
        </button>
        <button
          type="button"
          className={`quick-chip${soloSinVenir ? ' active' : ''}`}
          onClick={() => setSoloSinVenir(true)}
        >
          Hace tiempo que no vienen
        </button>
      </div>

      {loading ? (
        <PageSkeleton />
      ) : error ? (
        <ErrorState message={error} />
      ) : (
        <>
          <div className="table-wrap table-wrap--cards table-wrap--compact">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Teléfono</th>
                  <th>Puntos</th>
                  <th>Última visita</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {clients.map((client) => (
                  <tr key={client.id}>
                    <td className="cell-title">
                      {client.firstName} {client.lastName}
                    </td>
                    <td className="cell-meta">{client.phone}</td>
                    <td className="cell-meta" data-label="Puntos">
                      {client.loyaltyPoints}
                    </td>
                    <td className="cell-value">{haceCuanto(client.lastVisitAt)}</td>
                    <td className="data-table-actions" data-label="">
                      {soloSinVenir && (
                        <a
                          className="button-secondary"
                          href={whatsappLink(
                            client.phone,
                            `Hola ${client.firstName}! Hace tiempo que no te vemos por ${settings.name}. ¿Te reservo un turno?`
                          )}
                          target="_blank"
                          rel="noreferrer"
                        >
                          WhatsApp
                        </a>
                      )}
                      <Link className="button-secondary" to={`/admin/clientes/${client.id}`}>
                        Ver ficha
                      </Link>
                      <button type="button" onClick={() => setEditingClient(client)}>
                        Editar
                      </button>
                      {canRedeem && client.loyaltyPoints > 0 && (
                        <button
                          type="button"
                          aria-label="Canjear puntos"
                          onClick={() => handleRedeem(client)}
                        >
                          Canjear
                        </button>
                      )}
                      {canDelete && (
                        <button type="button" onClick={() => handleDelete(client.id)}>
                          Eliminar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {clients.length === 0 && (
                  <tr>
                    <td colSpan={5} data-label="">
                      <EmptyState
                        message={
                          q
                            ? `No encontramos clientes que coincidan con "${q}".`
                            : soloSinVenir
                              ? `Ningún cliente lleva más de ${DIAS_SIN_VENIR} días sin venir.`
                              : 'No hay clientes cargados todavía.'
                        }
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <ListFooter
            shown={clients.length}
            total={total}
            loading={loadingMore}
            onLoadMore={loadMore}
          />
        </>
      )}
    </div>
  );
}
