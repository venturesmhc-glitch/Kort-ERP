import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const dayOfWeekEnum = z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);

export const availabilityQuerySchema = z.object({
  barberoId: z.string().uuid('Barbero invalido'),
  date: z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)'),
});

export const createAppointmentSchema = z.object({
  firstName: z.string().min(1, 'El nombre es requerido'),
  lastName: z.string().min(1, 'El apellido es requerido'),
  phone: z.string().min(6, 'Telefono invalido'),
  email: z
    .union([z.string().email('Email invalido'), z.literal('')])
    .optional()
    .transform((value) => (value ? value : undefined)),
  barberoId: z.string().uuid('Barbero invalido'),
  tipoCorteId: z.string().uuid('Tipo de corte invalido'),
  date: z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)'),
  time: z.string().regex(timeRegex, 'Horario invalido (HH:mm)'),
  // Vinculo opcional con un pedido de merch ya confirmado desde el flujo "ver
  // mercancia" del wizard (ver merch.service.ts / StorePage.tsx).
  merchSaleId: z.string().uuid('Pedido invalido').optional(),
  // Codigo de cupon opcional ingresado en el paso "Confirma tu turno" del
  // wizard (ver discounts.service.ts / appointments.service.ts).
  discountCode: z.string().trim().min(1, 'El codigo es requerido').optional(),
});

// Carga desde el panel (agenda): cliente existente (clientId) o nuevo
// (nombre + apellido + telefono). barberoId lo ignora el rol Barbero.
export const createPanelAppointmentSchema = z
  .object({
    clientId: z.string().uuid('Cliente invalido').optional(),
    firstName: z.string().trim().min(1, 'El nombre es requerido').optional(),
    lastName: z.string().trim().min(1, 'El apellido es requerido').optional(),
    phone: z.string().trim().min(6, 'Telefono invalido').optional(),
    barberoId: z.string().uuid('Barbero invalido').optional(),
    tipoCorteId: z.string().uuid('Tipo de corte invalido'),
    date: z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)'),
    time: z.string().regex(timeRegex, 'Horario invalido (HH:mm)'),
    notes: z.string().trim().max(500, 'La nota es demasiado larga').optional(),
  })
  .refine((data) => data.clientId || (data.firstName && data.lastName && data.phone), {
    message: 'Elegi un cliente o carga nombre, apellido y telefono',
    path: ['clientId'],
  });

export const updateAppointmentStatusSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED']),
  // Al completar, el barbero puede cambiar el servicio realmente hecho (ej.
  // pidio corte y se hizo corte + barba): el corte se registra con este.
  tipoCorteId: z.string().uuid('Tipo de corte invalido').optional(),
  // Como pago, solo se usa al completar (queda en el corte).
  paymentMethod: z.enum(['CASH', 'TRANSFER', 'CARD']).optional(),
  // Propina al cobrar (solo al completar): va entera al barbero.
  tipAmount: z.number().int().min(0).max(10_000_000).optional(),
  tipPaymentMethod: z.enum(['CASH', 'TRANSFER', 'CARD']).optional(),
});

export const rescheduleAppointmentSchema = z.object({
  date: z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)'),
  time: z.string().regex(timeRegex, 'Horario invalido (HH:mm)'),
  // Opcional: "Cambiar barbero" desde el detalle del turno.
  barberoId: z.string().uuid('Barbero invalido').optional(),
});

export const createWorkScheduleSchema = z
  .object({
    barberoId: z.string().uuid('Barbero invalido'),
    dayOfWeek: dayOfWeekEnum,
    startTime: z.string().regex(timeRegex, 'Horario invalido (HH:mm)'),
    endTime: z.string().regex(timeRegex, 'Horario invalido (HH:mm)'),
  })
  .refine((data) => data.startTime < data.endTime, {
    message: 'El horario de inicio debe ser anterior al de fin',
    path: ['endTime'],
  });

export const updateWorkScheduleSchema = z
  .object({
    dayOfWeek: dayOfWeekEnum.optional(),
    startTime: z.string().regex(timeRegex, 'Horario invalido (HH:mm)').optional(),
    endTime: z.string().regex(timeRegex, 'Horario invalido (HH:mm)').optional(),
  })
  .refine((data) => !data.startTime || !data.endTime || data.startTime < data.endTime, {
    message: 'El horario de inicio debe ser anterior al de fin',
    path: ['endTime'],
  });

export const updateSettingsSchema = z.object({
  slotMinutes: z.number().int().positive().max(240, 'El lapso maximo es de 240 minutos'),
});

export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;
export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type CreatePanelAppointmentInput = z.infer<typeof createPanelAppointmentSchema>;
export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusSchema>;
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;
export type CreateWorkScheduleInput = z.infer<typeof createWorkScheduleSchema>;
export type UpdateWorkScheduleInput = z.infer<typeof updateWorkScheduleSchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
