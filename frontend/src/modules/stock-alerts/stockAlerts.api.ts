import { apiRequest } from '../../lib/apiClient';

export interface StockAlertItem {
  id: string;
  name: string;
  stock: number;
  stockMinimo: number | null;
  stockCritico: number | null;
  level: 'critico' | 'bajo';
  /** null = sin ventas ni consumos en los ultimos 30 dias. */
  daysRemaining: number | null;
  dailyAverage: number;
  supplierName: string | null;
  draftOrderId: string | null;
}

export interface StockAlerts {
  critical: number;
  low: number;
  total: number;
  items: StockAlertItem[];
}

export interface StockAlertSettings {
  criticalEmailEnabled: boolean;
  dailyDigestEnabled: boolean;
  dailyDigestTime: string;
}

export interface StockForecast {
  articleId: string;
  daysRemaining: number | null;
  dailyAverage: number;
}

export const getStockAlertsRequest = () => apiRequest<StockAlerts>('/stock-alerts');
export const getStockForecastRequest = () => apiRequest<StockForecast[]>('/stock-alerts/forecast');
export const getStockAlertSettingsRequest = () => apiRequest<StockAlertSettings>('/stock-alerts/settings');
export const updateStockAlertSettingsRequest = (input: StockAlertSettings) =>
  apiRequest<StockAlertSettings>('/stock-alerts/settings', { method: 'PUT', body: input });
export const createDraftOrderRequest = (articleId: string) =>
  apiRequest<{ orderId: string | null }>(`/stock-alerts/${articleId}/draft-order`, { method: 'POST' });

export function daysRemainingLabel(days: number | null): string {
  if (days === null) return 'Sin ventas en 30 dias';
  if (days === 0) return 'Agotado';
  return `~${days} dia${days === 1 ? '' : 's'}`;
}
