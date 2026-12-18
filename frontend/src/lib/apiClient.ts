const API_URL = import.meta.env.VITE_API_URL;
const TOKEN_KEY = 'kort-token';

// Multi-tenant: el wizard publico de turnos y la tienda viven bajo /t/:slug
// (ver router.tsx, PublicTenantGate) y el backend resuelve el tenant por ese
// slug en vez de por JWT (ver middleware/resolveTenantFromSlug.ts). Las
// paginas publicas siguen llamando a rutas '/public/...' como antes (ver
// turnos.api.ts, merch.api.ts, etc.) - resolvePublicPath() les antepone el
// slug activo en un solo lugar, sin tocar cada caller. PublicTenantGate lo
// setea de forma SINCRONICA durante el render (no en un efecto) para que ya
// este listo para cualquier fetch que dispare un componente hijo.
let publicTenantSlug: string | null = null;

export function setPublicTenantSlug(slug: string | null) {
  publicTenantSlug = slug;
}

export function getPublicTenantSlug() {
  return publicTenantSlug;
}

function resolvePublicPath(path: string): string {
  if (!path.startsWith('/public/')) {
    return path;
  }
  if (!publicTenantSlug) {
    throw new ApiError('No se pudo determinar la barberia (falta el slug en la URL)', 0);
  }
  return `/public/t/${publicTenantSlug}${path.slice('/public'.length)}`;
}

// El backend esta en Render plan free: si no tuvo trafico en ~15 min el
// servicio "duerme" y la primera request tarda 30-50s en responder mientras
// arranca de nuevo. 60s da margen a ese cold start sin dejar una request
// colgada para siempre si el backend esta realmente caido.
const REQUEST_TIMEOUT_MS = 60_000;

// status 0 identifica errores de red/timeout (no una respuesta HTTP real),
// asi la UI puede distinguir "credenciales invalidas" de "el backend esta
// arrancando o no responde" y mostrar un mensaje/retry acorde.
export function isColdStartError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 0;
}

async function fetchWithTimeout(input: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'El sistema esta iniciando y tardo demasiado en responder. Espera unos segundos y volve a intentar.',
        0
      );
    }
    const networkError = new ApiError('No se pudo conectar con el servidor. Revisa tu conexion e intenta de nuevo.', 0);
    networkError.transient = true;
    throw networkError;
  } finally {
    clearTimeout(timer);
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

// Forma de un issue de validacion Zod tal como lo manda errorHandler.ts del backend
// (res.status(400).json({ message, issues: err.issues })).
export interface ApiFieldIssue {
  path: (string | number)[];
  message: string;
}

export class ApiError extends Error {
  status: number;
  issues?: ApiFieldIssue[];
  // Fallo de red inmediato (no un timeout de 60s ni una respuesta del servidor):
  // es seguro reintentar los pedidos idempotentes.
  transient?: boolean;

  constructor(message: string, status: number, issues?: ApiFieldIssue[]) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.issues = issues;
  }
}

// Reintentos para mala conexion en el local (4G/wifi inestable, o el backend
// despertando en Render): solo pedidos idempotentes (GET/PUT/DELETE) y solo ante
// un corte de red inmediato o un 502/503/504 del proxy. Los POST no se
// reintentan: podrian duplicar un turno/corte/venta si la respuesta se perdio.
const IDEMPOTENT_METHODS = new Set(['GET', 'PUT', 'DELETE']);
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 800;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  input: string,
  init: RequestInit,
  method: string
): Promise<{ response: Response; retried: boolean }> {
  const canRetry = IDEMPOTENT_METHODS.has(method);
  for (let attempt = 0; ; attempt += 1) {
    const isLast = attempt >= MAX_RETRIES || !canRetry || navigator.onLine === false;
    try {
      const response = await fetchWithTimeout(input, init);
      if (!isLast && RETRYABLE_STATUS.has(response.status)) {
        await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
        continue;
      }
      return { response, retried: attempt > 0 };
    } catch (err) {
      if (isLast || !(err instanceof ApiError && err.transient)) throw err;
      await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
    }
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  auth?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true } = options;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const { response, retried } = await fetchWithRetry(
    `${API_URL}${resolvePublicPath(path)}`,
    {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    },
    method
  );

  // Un DELETE reintentado que da 404: el primer intento ya borro el recurso y
  // solo se perdio la respuesta, asi que es un exito.
  if (response.status === 204 || (method === 'DELETE' && retried && response.status === 404)) {
    return undefined as T;
  }

  const data = await response.json().catch(() => undefined);

  if (!response.ok) {
    throw new ApiError(data?.message ?? 'Error de red', response.status, data?.issues);
  }

  return data as T;
}

// Para endpoints multipart/form-data (ej. carga de imagenes) - apiRequest fuerza
// JSON, aca dejamos que el navegador arme el boundary del form-data solo.
export async function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetchWithTimeout(`${API_URL}${resolvePublicPath(path)}`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = await response.json().catch(() => undefined);

  if (!response.ok) {
    throw new ApiError(data?.message ?? 'Error de red', response.status, data?.issues);
  }

  return data as T;
}

// Archivos privados (fotos de clientes, consentimientos): un <img src> no puede
// llevar el Authorization header, asi que se descargan como blob con la sesion
// y se muestran con un object URL.
export async function apiFetchBlob(path: string): Promise<Blob> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetchWithTimeout(`${API_URL}${path}`, { headers });
  if (!response.ok) {
    const data = await response.json().catch(() => undefined);
    throw new ApiError(data?.message ?? 'No se pudo abrir el archivo', response.status, data?.issues);
  }
  return response.blob();
}

function filenameFromContentDisposition(header: string | null, fallback: string): string {
  const match = header?.match(/filename="?([^"]+)"?/);
  return match?.[1] ?? fallback;
}

// Para endpoints de exportacion (Excel/PDF, ver Reportes del Plan Integral):
// descarga el blob con el header de auth y dispara el guardado del navegador
// via un <a> temporal, ya que un <a href> directo no puede llevar el
// Authorization header.
export async function apiDownload(path: string, fallbackFilename: string): Promise<void> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetchWithTimeout(`${API_URL}${path}`, { headers });

  if (!response.ok) {
    const data = await response.json().catch(() => undefined);
    throw new ApiError(data?.message ?? 'No se pudo generar el archivo', response.status, data?.issues);
  }

  const blob = await response.blob();
  const filename = filenameFromContentDisposition(
    response.headers.get('Content-Disposition'),
    fallbackFilename
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
