import { apiRequest } from '../../lib/apiClient';
import type { Page } from '../../lib/usePagedList';
import type { Venta } from './ventas.types';
import type { ClienteVentaFormValues } from './ventas.schema';

interface SaleItemDto {
  id: string;
  articleId: string;
  article: { id: string; name: string };
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

interface SaleDto {
  id: string;
  clientId: string | null;
  client: { id: string; firstName: string; lastName: string; phone: string } | null;
  sellerId: string | null;
  seller: { id: string; firstName: string; lastName: string } | null;
  totalAmount: number;
  createdAt: string;
  items: SaleItemDto[];
}

function toVenta(dto: SaleDto): Venta {
  return {
    id: dto.id,
    clienteId: dto.clientId ?? undefined,
    clienteNombre: dto.client ? `${dto.client.firstName} ${dto.client.lastName}` : undefined,
    clienteTelefono: dto.client?.phone,
    vendedorNombre: dto.seller ? `${dto.seller.firstName} ${dto.seller.lastName}` : undefined,
    items: dto.items.map((item) => ({
      id: item.id,
      articuloId: item.articleId,
      articuloNombre: item.article.name,
      cantidad: item.quantity,
      precioUnitario: item.unitPrice,
      subtotal: item.subtotal,
    })),
    total: dto.totalAmount,
    fecha: dto.createdAt,
  };
}

export interface CrearVentaItemInput {
  articuloId: string;
  cantidad: number;
  precioUnitario: number;
}

export interface CrearVentaInput {
  items: CrearVentaItemInput[];
  clienteId?: string;
  clienteNuevo?: ClienteVentaFormValues;
  discountCode?: string;
}

export interface ListVentasFiltros {
  fechaDesde?: string;
  fechaHasta?: string;
  articuloId?: string;
}

export interface VentasPagina extends Page<Venta> {
  /** Suma de todas las ventas filtradas, no solo de las que trae la tanda. */
  totalVendido: number;
}

export async function listVentasRequest(
  filtros: ListVentasFiltros,
  page: number,
  pageSize: number
): Promise<VentasPagina> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (filtros.fechaDesde) params.set('dateFrom', filtros.fechaDesde);
  if (filtros.fechaHasta) params.set('dateTo', filtros.fechaHasta);
  if (filtros.articuloId) params.set('articleId', filtros.articuloId);
  const data = await apiRequest<Page<SaleDto> & { totalAmount: number }>(`/sales?${params}`);
  return { items: data.items.map(toVenta), total: data.total, totalVendido: data.totalAmount };
}

export async function crearVentaRequest(input: CrearVentaInput): Promise<Venta> {
  const dto = await apiRequest<SaleDto>('/sales', {
    method: 'POST',
    body: {
      items: input.items.map((item) => ({
        articleId: item.articuloId,
        quantity: item.cantidad,
        unitPrice: item.precioUnitario,
      })),
      clientId: input.clienteId,
      client: input.clienteNuevo,
      discountCode: input.discountCode,
    },
  });
  return toVenta(dto);
}
