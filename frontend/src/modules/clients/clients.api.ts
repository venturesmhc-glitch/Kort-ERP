import { apiRequest } from '../../lib/apiClient';
import type { Client, ClientInput } from './clients.types';

export interface ClientPage {
  items: Client[];
  total: number;
  page: number;
  totalPages: number;
}

const CLIENTS_PAGE_SIZE = 50;

// q busca por nombre, apellido o telefono en TODOS los clientes, no solo en la
// pagina cargada. inactiveDays: los que vinieron alguna vez pero no en los
// ultimos N dias (recontacto).
export function listClientsRequest(options: { page?: number; q?: string; inactiveDays?: number } = {}) {
  const params = new URLSearchParams({
    page: String(options.page ?? 1),
    pageSize: String(CLIENTS_PAGE_SIZE),
  });
  if (options.q) params.set('q', options.q);
  if (options.inactiveDays) params.set('inactiveDays', String(options.inactiveDays));
  return apiRequest<ClientPage>(`/clients?${params}`);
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
