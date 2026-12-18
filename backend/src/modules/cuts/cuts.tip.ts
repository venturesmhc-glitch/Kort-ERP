import type { PaymentMethod } from '@prisma/client';

export interface TipInput {
  tipAmount?: number;
  tipPaymentMethod?: PaymentMethod;
}

// Propina siempre consistente: sin monto no hay medio de pago, y con monto el
// medio por defecto es efectivo. Un monto negativo o invalido cuenta como 0.
export function normalizeTip(input: TipInput): { tipAmount: number; tipPaymentMethod: PaymentMethod | null } {
  const tipAmount = input.tipAmount && input.tipAmount > 0 ? Math.floor(input.tipAmount) : 0;
  return { tipAmount, tipPaymentMethod: tipAmount > 0 ? (input.tipPaymentMethod ?? 'CASH') : null };
}
