import { apiRequest } from '../../lib/apiClient';
import type { Client, ClientInput } from './clients.types';

// El backend pagina (ver backend/src/utils/pagination.ts), pero los 3
// consumidores de esta funcion (ClientsPage, y los selectores de cliente de
// CorteForm/VentaForm) todavia esperan "la lista completa" - se desenvuelve
// items aca para no tener que tocarlos a todos.
// inactiveDays: solo clientes que vinieron alguna vez pero no en los ultimos N
// dias (recontacto), los que se fueron hace menos primero.
export async function listClientsRequest(options?: { inactiveDays?: number }): Promise<Client[]> {
  const query = options?.inactiveDays ? `?inactiveDays=${options.inactiveDays}` : '';
  const { items } = await apiRequest<{ items: Client[] }>(`/clients${query}`);
  return items;
}

export function createClientRequest(input: ClientInput) {
  return apiRequest<Client>('/clients', { method: 'POST', body: input });
}

export function updateClientRequest(id: string, input: ClientInput) {
  return apiRequest<Client>(`/clients/${id}`, { method: 'PUT', body: input });
}

export function deleteClientRequest(id: string) {
  return apiRequest<void>(`/clients/${id}`, { method: 'DELETE' });
}

// Autocompletado de clientes (carga rapida de turnos/cortes): busca en el
// servidor por nombre, apellido o telefono en vez de traer la lista completa.
export async function searchClientsRequest(q: string, limit = 8): Promise<Client[]> {
  const { items } = await apiRequest<{ items: Client[] }>(
    `/clients?q=${encodeURIComponent(q)}&pageSize=${limit}`
  );
  return items;
}

export interface ClientVisit {
  id: string;
  fecha: string;
  precio: number;
  barberoId: string;
  barberoNombre: string;
  tipoCorteId: string;
  tipoCorteNombre: string;
  // Nota del servicio (opcional).
  nota?: string | null;
}

export function getClientRequest(id: string) {
  return apiRequest<Client & { email?: string | null }>(`/clients/${id}`);
}

// Ultimas visitas (cortes) del cliente, para el detalle del turno y la ficha.
export function listClientVisitsRequest(id: string, limit = 3) {
  return apiRequest<ClientVisit[]>(`/clients/${id}/visits?limit=${limit}`);
}
