import { apiRequest } from '../../lib/apiClient';
import type { Discount, DiscountScope, DiscountType } from './discounts.types';
import type { DiscountFormValues } from './discounts.schema';

interface DiscountDto {
  id: string;
  code: string;
  name: string;
  type: DiscountType;
  scope: DiscountScope;
  value: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number | null;
  maxUses: number | null;
  maxUsesPerUser: number | null;
  usesCount: number;
  applicableItems: string[];
  applicableCategories: string[];
  validFrom: string | null;
  validUntil: string | null;
  isActive: boolean;
  createdAt: string;
}

function toDiscount(dto: DiscountDto): Discount {
  return {
    id: dto.id,
    code: dto.code,
    name: dto.name,
    type: dto.type,
    scope: dto.scope,
    value: dto.value,
    maxDiscountAmount: dto.maxDiscountAmount ?? undefined,
    minOrderAmount: dto.minOrderAmount ?? undefined,
    maxUses: dto.maxUses ?? undefined,
    maxUsesPerUser: dto.maxUsesPerUser ?? undefined,
    usesCount: dto.usesCount,
    applicableItems: dto.applicableItems,
    applicableCategories: dto.applicableCategories,
    validFrom: dto.validFrom ?? undefined,
    validUntil: dto.validUntil ?? undefined,
    isActive: dto.isActive,
    createdAt: dto.createdAt,
  };
}

function fromFormValues(input: DiscountFormValues) {
  return {
    code: input.code || undefined,
    name: input.name,
    type: input.type,
    scope: input.scope,
    value: input.value,
    // null (y no undefined) para que vaciar un limite o una fecha al editar lo quite.
    maxDiscountAmount: input.maxDiscountAmount ?? null,
    minOrderAmount: input.minOrderAmount ?? null,
    maxUses: input.maxUses ?? null,
    maxUsesPerUser: input.maxUsesPerUser ?? null,
    applicableItems: input.applicableItems ?? [],
    applicableCategories: input.applicableCategories ?? [],
    validFrom: input.validFrom || null,
    validUntil: input.validUntil || null,
    isActive: input.isActive,
  };
}

export async function listDiscountsRequest(): Promise<Discount[]> {
  const dtos = await apiRequest<DiscountDto[]>('/discounts');
  return dtos.map(toDiscount);
}

export async function createDiscountRequest(input: DiscountFormValues): Promise<Discount> {
  const dto = await apiRequest<DiscountDto>('/discounts', { method: 'POST', body: fromFormValues(input) });
  return toDiscount(dto);
}

export async function updateDiscountRequest(id: string, input: DiscountFormValues): Promise<Discount> {
  const dto = await apiRequest<DiscountDto>(`/discounts/${id}`, { method: 'PATCH', body: fromFormValues(input) });
  return toDiscount(dto);
}

export function deleteDiscountRequest(id: string): Promise<void> {
  return apiRequest<void>(`/discounts/${id}`, { method: 'DELETE' });
}

export interface DiscountPortion {
  subtotal: number;
  discountAmount: number;
  total: number;
}

export interface ValidateDiscountResult {
  valid: boolean;
  reason?: string;
  discount?: { id: string; code: string; name: string; type: DiscountType; scope: DiscountScope };
  merch?: DiscountPortion;
  corte?: DiscountPortion;
}

interface ValidateDiscountInput {
  code: string;
  items?: { articleId: string; quantity: number }[];
  merchSaleId?: string;
  corte?: { tipoCorteId: string };
  /** Para los cupones con limite de usos por cliente. */
  clientPhone?: string;
}

/** Vista previa del cupon en el panel (Ventas): usa la sesion del equipo. */
export function validateDiscountRequest(input: ValidateDiscountInput): Promise<ValidateDiscountResult> {
  return apiRequest<ValidateDiscountResult>('/discounts/validate', { method: 'POST', body: input });
}

/** Lo mismo para la reserva web: sin sesion, la barberia sale de la URL. */
export function validatePublicDiscountRequest(input: ValidateDiscountInput): Promise<ValidateDiscountResult> {
  return apiRequest<ValidateDiscountResult>('/public/discounts/validate', {
    method: 'POST',
    auth: false,
    body: input,
  });
}
