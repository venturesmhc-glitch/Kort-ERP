import { apiRequest } from '../../lib/apiClient';
import type { CatalogInput, CatalogItem, CatalogKey } from './catalogs.types';

interface ItemDto {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  price: number | null;
}

function toItem(dto: ItemDto): CatalogItem {
  return {
    id: dto.id,
    nombre: dto.name,
    descripcion: dto.description ?? undefined,
    activo: dto.active,
    precio: dto.price ?? undefined,
  };
}

function fromInput(input: CatalogInput) {
  return {
    name: input.nombre,
    description: input.descripcion,
    active: input.activo,
    price: input.precio,
  };
}

export async function listCatalogItemsRequest(key: CatalogKey): Promise<CatalogItem[]> {
  const dtos = await apiRequest<ItemDto[]>(`/catalogs/${key}/items?includeInactive=true`);
  return dtos.map(toItem);
}

export async function createCatalogItemRequest(key: CatalogKey, input: CatalogInput): Promise<CatalogItem> {
  const dto = await apiRequest<ItemDto>(`/catalogs/${key}/items`, { method: 'POST', body: fromInput(input) });
  return toItem(dto);
}

export async function updateCatalogItemRequest(
  key: CatalogKey,
  id: string,
  input: CatalogInput
): Promise<CatalogItem> {
  const dto = await apiRequest<ItemDto>(`/catalogs/${key}/items/${id}`, {
    method: 'PUT',
    body: fromInput(input),
  });
  return toItem(dto);
}

export async function deleteCatalogItemRequest(key: CatalogKey, id: string): Promise<void> {
  return apiRequest<void>(`/catalogs/${key}/items/${id}`, { method: 'DELETE' });
}

export async function listActiveCatalogItemsRequest(key: CatalogKey): Promise<CatalogItem[]> {
  const dtos = await apiRequest<ItemDto[]>(`/catalogs/${key}/items`);
  return dtos.map(toItem);
}

// Sin autenticacion: usado por la landing publica (wizard de turnos, tienda),
// solo expone las keys de la whitelist del backend (ver PUBLIC_CATALOG_KEYS).
export async function listPublicCatalogItemsRequest(key: CatalogKey): Promise<CatalogItem[]> {
  const dtos = await apiRequest<{ id: string; name: string; price: number | null }[]>(
    `/public/catalogs/${key}/items`,
    { auth: false }
  );
  return dtos.map((dto) => ({ id: dto.id, nombre: dto.name, activo: true, precio: dto.price ?? undefined }));
}
