import { apiRequest } from '../../lib/apiClient';

export type WaitlistStatus = 'WAITING' | 'NOTIFIED' | 'BOOKED' | 'EXPIRED';

export type WaitlistFranja = 'MANANA' | 'TARDE' | 'NOCHE' | 'CUALQUIERA';

export const FRANJA_OPTIONS: { value: WaitlistFranja; label: string }[] = [
  { value: 'MANANA', label: 'Mañana' },
  { value: 'TARDE', label: 'Tarde' },
  { value: 'NOCHE', label: 'Noche' },
  { value: 'CUALQUIERA', label: 'Cualquier horario' },
];

export interface WaitlistEntry {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  date: string;
  timeFrom: string;
  timeTo: string;
  status: WaitlistStatus;
  notifiedAt: string | null;
  offerExpiresAt: string | null;
  offeredScheduledAt: string | null;
  createdAt: string;
  tipoCorte: { id: string; name: string };
  barbero: { id: string; firstName: string; lastName: string } | null;
}

export interface WaitlistConfig {
  enabled: boolean;
  offerMinutes: number;
}

export interface WaitlistOffer {
  status: WaitlistStatus;
  live: boolean;
  firstName: string;
  servicio: string;
  barbero: string | null;
  scheduledAt: string | null;
  expiresAt: string | null;
}

export interface BookedOffer {
  code: string;
  scheduledAt: string;
  barbero: { firstName: string; lastName: string };
  tipoCorte: { name: string };
}

// --- Panel ---

export function listWaitlistRequest() {
  return apiRequest<WaitlistEntry[]>('/waitlist');
}

export function deleteWaitlistRequest(id: string) {
  return apiRequest<void>(`/waitlist/${id}`, { method: 'DELETE' });
}

export function getWaitlistConfigRequest() {
  return apiRequest<WaitlistConfig>('/waitlist/config');
}

export function updateWaitlistConfigRequest(input: Partial<WaitlistConfig>) {
  return apiRequest<WaitlistConfig>('/waitlist/config', { method: 'PUT', body: input });
}

// --- Sitio publico (sin auth) ---

export function getPublicWaitlistConfigRequest() {
  return apiRequest<{ enabled: boolean }>('/public/waitlist/config', { auth: false });
}

export function joinWaitlistRequest(input: {
  firstName: string;
  lastName: string;
  phone: string;
  tipoCorteId: string;
  barberoId?: string;
  date: string;
  franja: WaitlistFranja;
}) {
  return apiRequest<{ ok: true }>('/public/waitlist', { method: 'POST', auth: false, body: input });
}

export function getOfferRequest(token: string) {
  return apiRequest<WaitlistOffer>(`/public/waitlist/offers/${encodeURIComponent(token)}`, { auth: false });
}

export function bookOfferRequest(token: string) {
  return apiRequest<BookedOffer>(`/public/waitlist/offers/${encodeURIComponent(token)}/book`, {
    method: 'POST',
    auth: false,
  });
}

export function franjaLabel(entry: Pick<WaitlistEntry, 'timeFrom' | 'timeTo'>): string {
  if (entry.timeFrom === '00:00' && entry.timeTo === '24:00') return 'Cualquier horario';
  if (entry.timeFrom === '00:00') return 'Mañana';
  if (entry.timeFrom === '13:00') return 'Tarde';
  if (entry.timeFrom === '20:00') return 'Noche';
  return `${entry.timeFrom} a ${entry.timeTo}`;
}
