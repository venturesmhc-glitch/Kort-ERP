import type { MetodoPago } from '../../lib/metodoPago';

export interface Corte {
  id: string;
  clienteNombre: string;
  clienteApellido: string;
  clienteTelefono: string;
  barberoId: string;
  barberoNombre: string;
  tipoCorteId: string;
  tipoCorteNombre: string;
  precio: number;
  metodoPago: MetodoPago;
  /** Propina (0 si no hubo): va entera al barbero. */
  propina: number;
  propinaMetodo?: MetodoPago;
  fecha: string;
  appointmentId?: string;
  /** Cliente del corte (null en un corte "al paso"). */
  clienteId?: string;
}

export type CorteInput = Omit<Corte, 'id'>;
