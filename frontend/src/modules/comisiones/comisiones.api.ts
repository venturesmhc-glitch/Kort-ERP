import { apiDownload, apiRequest } from '../../lib/apiClient';

export interface LiquidationRow {
  barberoId: string;
  barberoNombre: string;
  ratesConfigured: boolean;
  servicesCount: number;
  servicesTotal: number;
  servicesCommission: number;
  productsCount: number;
  productsTotal: number;
  productsCommission: number;
  tipsTotal: number;
  totalToPay: number;
}

export interface ClosedLiquidation extends Omit<LiquidationRow, 'ratesConfigured'> {
  id: string;
  periodFrom: string;
  periodTo: string;
  paidAt: string;
}

export interface LiquidationView {
  desde: string;
  hasta: string;
  pending: LiquidationRow[];
  closed: ClosedLiquidation[];
  totals: { pendingToPay: number };
  reconciliation: { cortesCount: number; cortesTotal: number; cajaCortesTotal: number; matches: boolean };
}

export interface CommissionException {
  tipoCorteId: string;
  tipoCorteNombre: string;
  percent: number;
}

export interface CommissionSetting {
  barberoId: string;
  nombre: string;
  configured: boolean;
  servicePercent: number;
  productPercent: number;
  exceptions: CommissionException[];
}

export interface LiquidationFilters {
  desde: string;
  hasta: string;
  barberoId?: string;
}

function query(filters: LiquidationFilters, extra?: Record<string, string>) {
  const params = new URLSearchParams({ desde: filters.desde, hasta: filters.hasta, ...extra });
  if (filters.barberoId) params.set('barberoId', filters.barberoId);
  return params.toString();
}

export function getLiquidationRequest(filters: LiquidationFilters) {
  return apiRequest<LiquidationView>(`/commissions/liquidations?${query(filters)}`);
}

export function closeLiquidationRequest(input: { barberoId: string; desde: string; hasta: string }) {
  return apiRequest<{ id: string }>('/commissions/liquidations', { method: 'POST', body: input });
}

export function exportLiquidationRequest(filters: LiquidationFilters, format: 'xlsx' | 'pdf') {
  return apiDownload(`/commissions/liquidations/export?${query(filters, { format })}`, `liquidacion.${format}`);
}

export function listCommissionSettingsRequest() {
  return apiRequest<CommissionSetting[]>('/commissions/settings');
}

export function updateCommissionSettingsRequest(
  barberoId: string,
  input: { servicePercent: number; productPercent: number; exceptions: { tipoCorteId: string; percent: number }[] }
) {
  return apiRequest<CommissionSetting>(`/commissions/settings/${barberoId}`, { method: 'PUT', body: input });
}
