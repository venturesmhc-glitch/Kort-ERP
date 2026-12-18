// Calculo puro (sin base de datos) de la liquidacion de un barbero. Los
// porcentajes viajan en puntos base (2500 = 25 %) para no usar floats; cada
// comision se redondea POR OPERACION (corte/venta) y el total es la suma de
// esos redondeos, asi lo que se guarda por corte suma exactamente el total.

export interface CommissionRates {
  servicePercentBps: number;
  productPercentBps: number;
  /** Excepcion por tipo de servicio: tipoCorteId -> puntos base. */
  exceptions: ReadonlyMap<string, number>;
}

export interface LiquidableCut {
  id: string;
  /** Precio ya cobrado (con descuento/cupon aplicado), NO el precio de lista. */
  price: number;
  tipoCorteId: string;
  tipAmount: number;
}

export interface LiquidableSale {
  id: string;
  /** Total ya con el descuento restado. */
  totalAmount: number;
}

export interface LiquidationCalc {
  servicesCount: number;
  servicesTotal: number;
  servicesCommission: number;
  productsCount: number;
  productsTotal: number;
  productsCommission: number;
  tipsTotal: number;
  /** Comision + propinas: lo que se le paga al barbero. */
  totalToPay: number;
  cutCommissions: Map<string, number>;
  saleCommissions: Map<string, number>;
}

export function percentToBps(percent: number): number {
  return Math.round(percent * 100);
}

export function bpsToPercent(bps: number): number {
  return bps / 100;
}

export function commissionAmount(base: number, bps: number): number {
  return Math.round((base * bps) / 10_000);
}

export function servicePercentBps(rates: CommissionRates, tipoCorteId: string): number {
  return rates.exceptions.get(tipoCorteId) ?? rates.servicePercentBps;
}

export function calculateLiquidation(
  cuts: readonly LiquidableCut[],
  sales: readonly LiquidableSale[],
  rates: CommissionRates
): LiquidationCalc {
  const cutCommissions = new Map<string, number>();
  let servicesTotal = 0;
  let servicesCommission = 0;
  let tipsTotal = 0;
  for (const cut of cuts) {
    const commission = commissionAmount(cut.price, servicePercentBps(rates, cut.tipoCorteId));
    cutCommissions.set(cut.id, commission);
    servicesTotal += cut.price;
    servicesCommission += commission;
    // La propina va entera al barbero y no entra en la base de la comision.
    tipsTotal += cut.tipAmount;
  }

  const saleCommissions = new Map<string, number>();
  let productsTotal = 0;
  let productsCommission = 0;
  for (const sale of sales) {
    const commission = commissionAmount(sale.totalAmount, rates.productPercentBps);
    saleCommissions.set(sale.id, commission);
    productsTotal += sale.totalAmount;
    productsCommission += commission;
  }

  return {
    servicesCount: cuts.length,
    servicesTotal,
    servicesCommission,
    productsCount: sales.length,
    productsTotal,
    productsCommission,
    tipsTotal,
    totalToPay: servicesCommission + productsCommission + tipsTotal,
    cutCommissions,
    saleCommissions,
  };
}

// Dia "YYYY-MM-DD" -> instante, en hora de Argentina (UTC-3, sin DST) sin
// depender de la zona del proceso (en produccion corre en UTC).
export function businessDayStart(day: string): Date {
  return new Date(`${day}T00:00:00-03:00`);
}

export function businessDayEnd(day: string): Date {
  return new Date(`${day}T23:59:59.999-03:00`);
}
