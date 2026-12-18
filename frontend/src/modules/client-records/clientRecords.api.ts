import { apiFetchBlob, apiRequest, apiUpload } from '../../lib/apiClient';

export interface ClientCapabilities {
  aestheticEnabled: boolean;
  /** Estetica activa Y el usuario es Encargado/Dev o atendio a este cliente. */
  canViewAesthetic: boolean;
}

export interface ClientProfile {
  birthDate: string | null;
  notes: string | null;
  preferences: string | null;
  tags: string[];
}

export type PhotoKind = 'BEFORE' | 'AFTER' | 'OTHER';

export interface ClientPhoto {
  id: string;
  kind: PhotoKind;
  note: string | null;
  cutId: string | null;
  createdAt: string;
  cutAt: string | null;
  tipoCorteNombre: string | null;
  canDelete: boolean;
}

export interface AestheticRecord {
  allergies: string | null;
  previousTreatments: string | null;
  contraindications: string | null;
  notes: string | null;
}

export interface ClientConsent {
  id: string;
  treatment: string;
  signedAt: string;
  mimeType: string;
  createdAt: string;
}

const base = '/client-records';

export const getRecordSettingsRequest = () => apiRequest<{ aestheticEnabled: boolean }>(`${base}/settings`);
export const updateRecordSettingsRequest = (aestheticEnabled: boolean) =>
  apiRequest<{ aestheticEnabled: boolean }>(`${base}/settings`, { method: 'PUT', body: { aestheticEnabled } });

export const getCapabilitiesRequest = (clientId: string) =>
  apiRequest<ClientCapabilities>(`${base}/${clientId}/capabilities`);

export const getProfileRequest = (clientId: string) => apiRequest<ClientProfile>(`${base}/${clientId}/profile`);
export const updateProfileRequest = (clientId: string, input: ClientProfile) =>
  apiRequest<ClientProfile>(`${base}/${clientId}/profile`, { method: 'PUT', body: input });

export const listPhotosRequest = (clientId: string) => apiRequest<ClientPhoto[]>(`${base}/${clientId}/photos`);

export function uploadPhotoRequest(
  clientId: string,
  file: File,
  options: { kind: PhotoKind; cutId?: string; note?: string }
) {
  const form = new FormData();
  form.append('kind', options.kind);
  if (options.cutId) form.append('cutId', options.cutId);
  if (options.note) form.append('note', options.note);
  form.append('file', file);
  return apiUpload<{ id: string }>(`${base}/${clientId}/photos`, form);
}

export const deletePhotoRequest = (photoId: string) =>
  apiRequest<void>(`${base}/photos/${photoId}`, { method: 'DELETE' });

export const photoFilePath = (photoId: string) => `${base}/photos/${photoId}/file`;
export const consentFilePath = (consentId: string) => `${base}/consents/${consentId}/file`;

export const getAestheticRequest = (clientId: string) => apiRequest<AestheticRecord>(`${base}/${clientId}/aesthetic`);
export const updateAestheticRequest = (clientId: string, input: AestheticRecord) =>
  apiRequest<AestheticRecord>(`${base}/${clientId}/aesthetic`, { method: 'PUT', body: input });

export const listConsentsRequest = (clientId: string) => apiRequest<ClientConsent[]>(`${base}/${clientId}/consents`);

export function uploadConsentRequest(clientId: string, file: File, treatment: string, signedAt: string) {
  const form = new FormData();
  form.append('treatment', treatment);
  form.append('signedAt', signedAt);
  form.append('file', file);
  return apiUpload<{ id: string }>(`${base}/${clientId}/consents`, form);
}

export const deleteConsentRequest = (consentId: string) =>
  apiRequest<void>(`${base}/consents/${consentId}`, { method: 'DELETE' });

// Abre un archivo privado en otra pestana. La pestana se abre antes de la
// descarga (dentro del click) para que el bloqueador de popups no la frene.
export async function openPrivateFile(path: string): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const url = URL.createObjectURL(await apiFetchBlob(path));
    if (tab) {
      tab.location.href = url;
    } else {
      window.location.href = url;
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}
