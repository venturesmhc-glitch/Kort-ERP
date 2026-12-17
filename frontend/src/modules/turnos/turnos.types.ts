export type DiaSemana = 'LUN' | 'MAR' | 'MIE' | 'JUE' | 'VIE' | 'SAB' | 'DOM';

export const DIAS_SEMANA: DiaSemana[] = ['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB', 'DOM'];

export const DIA_LABELS: Record<DiaSemana, string> = {
  LUN: 'Lunes',
  MAR: 'Martes',
  MIE: 'Miercoles',
  JUE: 'Jueves',
  VIE: 'Viernes',
  SAB: 'Sabado',
  DOM: 'Domingo',
};

export interface Horario {
  id: string;
  barberoId: string;
  barberoNombre: string;
  dia: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

export type HorarioInput = Omit<Horario, 'id'>;

// El lapso por turno es una configuracion global (no por horario), ver skills.md.
export interface AppointmentSettings {
  slotMinutos: number;
}

export type TurnoEstado = 'pendiente' | 'confirmado' | 'completado' | 'cancelado';

export const TURNO_ESTADO_LABELS: Record<TurnoEstado, string> = {
  pendiente: 'Pendiente',
  confirmado: 'Confirmado',
  completado: 'Completado',
  cancelado: 'Cancelado',
};

export interface Turno {
  id: string;
  codigo: string;
  clienteId?: string;
  clienteNombre: string;
  clienteApellido: string;
  clienteTelefono: string;
  clienteEmail?: string;
  barberoId: string;
  barberoNombre: string;
  fecha: string;
  hora: string;
  tipoCorteId: string;
  tipoCorteNombre: string;
  estado: TurnoEstado;
  // Nota libre cargada desde el panel (solo lectura en el detalle).
  notas?: string;
}

export type TurnoInput = Omit<Turno, 'id' | 'codigo' | 'estado' | 'clienteId' | 'notas'> & {
  // Vinculo opcional con un pedido de merch ya confirmado (ver
  // public-store/store.types.ts), cuando el cliente paso por "ver mercancia"
  // antes de confirmar el turno.
  merchSaleId?: string;
  // Cupon ingresado en el paso "Confirma tu turno" (ver discounts.service.ts):
  // aplica al corte, y si hay merchSaleId, tambien al pedido de merch.
  discountCode?: string;
};
