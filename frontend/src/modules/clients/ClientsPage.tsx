import { useEffect, useState } from 'react';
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
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [soloSinVenir, setSoloSinVenir] = useState(false);
  const { settings } = useBusinessSettings();

  async function loadClients(inactive = soloSinVenir) {
    setLoading(true);
    setError(null);
    try {
      const data = await listClientsRequest(inactive ? { inactiveDays: DIAS_SIN_VENIR } : undefined);
      setClients(data);
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudieron cargar los clientes.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadClients();
  }, []);

  async function handleCreate(values: ClientFormValues) {
    await createClientRequest(values);
    setShowForm(false);
    await loadClients();
  }

  async function handleUpdate(values: ClientFormValues) {
    if (!editingClient) return;
    await updateClientRequest(editingClient.id, values);
    setEditingClient(null);
    await loadClients();
  }

  async function handleDelete(id: string) {
    if (!(await confirmAction({ title: 'Eliminar cliente', message: 'Se borra la ficha del cliente. Si tiene turnos, cortes o ventas, no se va a poder eliminar.', confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await deleteClientRequest(id);
      await loadClients();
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
      await loadClients();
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

      {showForm && (
        <ClientForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />
      )}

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

      <div className="quick-chips" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`quick-chip${soloSinVenir ? '' : ' active'}`}
          onClick={() => {
            setSoloSinVenir(false);
            loadClients(false);
          }}
        >
          Todos
        </button>
        <button
          type="button"
          className={`quick-chip${soloSinVenir ? ' active' : ''}`}
          onClick={() => {
            setSoloSinVenir(true);
            loadClients(true);
          }}
        >
          Hace tiempo que no vienen
        </button>
      </div>

      {loading ? (
        <PageSkeleton />
      ) : error ? (
        <ErrorState message={error} />
      ) : (
        <div className="table-wrap table-wrap--cards">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Apellido</th>
                <th>Teléfono</th>
                <th>Puntos</th>
                <th>Última visita</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client) => (
                <tr key={client.id}>
                  <td data-label="Nombre">{client.firstName}</td>
                  <td data-label="Apellido">{client.lastName}</td>
                  <td data-label="Teléfono">{client.phone}</td>
                  <td data-label="Puntos">{client.loyaltyPoints}</td>
                  <td data-label="Última visita">{haceCuanto(client.lastVisitAt)}</td>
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
                      <button type="button" onClick={() => handleRedeem(client)}>
                        Canjear puntos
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
                  <td colSpan={6} data-label="">
                    <EmptyState
                      message={
                        soloSinVenir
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
      )}
    </div>
  );
}
