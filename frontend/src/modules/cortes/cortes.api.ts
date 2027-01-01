import { apiRequest } from '../../lib/apiClient';
import { rangeQuery, type DateRange } from '../../lib/format';
import type { Page } from '../../lib/usePagedList';
import type { MetodoPago } from '../../lib/metodoPago';
import type { Corte } from './cortes.types';
import type { CorteFormValues } from './cortes.schema';

interface CutDto {
  id: string;
  price: number;
  paymentMethod: MetodoPago;
  tipAmount?: number;
  tipPaymentMethod?: MetodoPago | null;
  cutAt: string;
  appointmentId: string | null;
  clientId?: string | null;
  // null en un corte "al paso" cargado sin cliente.
  client: { firstName: string; lastName: string; phone: string } | null;
  barberoId: string;
  barbero: { firstName: string; lastName: string };
  tipoCorteId: string;
  tipoCorte: { name: string };
}

// cutAt viaja como instante UTC; se muestra como fecha calendario local.
function toLocalDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function toCorte(dto: CutDto): Corte {
  return {
    id: dto.id,
    clienteNombre: dto.client?.firstName ?? 'Sin cliente',
    clienteApellido: dto.client?.lastName ?? '',
    clienteTelefono: dto.client?.phone ?? '',
    barberoId: dto.barberoId,
    barberoNombre: `${dto.barbero.firstName} ${dto.barbero.lastName}`,
    tipoCorteId: dto.tipoCorteId,
    tipoCorteNombre: dto.tipoCorte.name,
    precio: dto.price,
    metodoPago: dto.paymentMethod ?? 'CASH',
    propina: dto.tipAmount ?? 0,
    propinaMetodo: dto.tipPaymentMethod ?? undefined,
    fecha: toLocalDate(dto.cutAt),
    appointmentId: dto.appointmentId ?? undefined,
    clienteId: dto.clientId ?? undefined,
  };
}

/** Todos los cortes de un rango corto. Para el historial: listCortesHistorialRequest. */
export async function listCortesRequest(range: DateRange): Promise<Corte[]> {
  const dtos = await apiRequest<CutDto[]>(`/cuts${rangeQuery(range)}`);
  return dtos.map(toCorte);
}

/** Historial por tandas, del mas nuevo al mas viejo. */
export async function listCortesHistorialRequest(
  range: DateRange,
  page: number,
  pageSize: number
): Promise<Page<Corte>> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (range.desde) params.set('desde', range.desde);
  if (range.hasta) params.set('hasta', range.hasta);
  const data = await apiRequest<Page<CutDto>>(`/cuts/history?${params}`);
  return { items: data.items.map(toCorte), total: data.total };
}

export function deleteCorteRequest(id: string): Promise<void> {
  return apiRequest<void>(`/cuts/${id}`, { method: 'DELETE' });
}

export async function crearCorteRequest(input: CorteFormValues): Promise<Corte> {
  const dto = await apiRequest<CutDto>('/cuts', {
    method: 'POST',
    body: {
      firstName: input.clienteNombre || undefined,
      lastName: input.clienteApellido || undefined,
      phone: input.clienteTelefono || undefined,
      barberoId: input.barberoId,
      tipoCorteId: input.tipoCorteId,
      price: input.precio,
      paymentMethod: input.metodoPago,
      tipAmount: input.propina > 0 ? input.propina : undefined,
      tipPaymentMethod: input.propina > 0 ? input.propinaMetodo : undefined,
      appointmentId: input.appointmentId || undefined,
      note: input.nota || undefined,
      cutAt: input.fecha,
    },
  });
  return toCorte(dto);
}
