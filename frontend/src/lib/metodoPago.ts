// Medio de pago de un corte: solo informativo, sirve para cuadrar la caja del
// dia (cuanto hay en efectivo y cuanto entro por transferencia/tarjeta).
export type MetodoPago = 'CASH' | 'TRANSFER' | 'CARD';

export const METODOS_PAGO: MetodoPago[] = ['CASH', 'TRANSFER', 'CARD'];

export const METODO_PAGO_LABELS: Record<MetodoPago, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  CARD: 'Tarjeta',
};

// Se recuerda el ultimo medio usado en este dispositivo: la mayoria de los
// cobros son iguales al anterior, asi el barbero cobra con un toque sin tocar
// esta eleccion.
const STORAGE_KEY = 'kort.lastMetodoPago';

export function getLastMetodoPago(): MetodoPago {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && (METODOS_PAGO as string[]).includes(stored)) return stored as MetodoPago;
  } catch {
    // localStorage no disponible: se usa el default.
  }
  return 'CASH';
}

export function rememberMetodoPago(metodo: MetodoPago) {
  try {
    localStorage.setItem(STORAGE_KEY, metodo);
  } catch {
    // Best-effort.
  }
}
