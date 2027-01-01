import { z } from 'zod';
import { dateRangeQuerySchema } from '../../utils/dateRange.js';
import { paginationQuerySchema } from '../../utils/pagination.js';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

// El cliente es opcional (corte "al paso" sin nombre ni telefono), pero si se
// carga tiene que venir completo: nombre, apellido y telefono.
export const createCutSchema = z.object({
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z.string().optional(),
  email: z
    .union([z.string().email('Email inválido'), z.literal('')])
    .optional()
    .transform((value) => (value ? value : undefined)),
  barberoId: z.string().uuid('Barbero inválido'),
  tipoCorteId: z.string().uuid('Tipo de corte inválido'),
  price: z.number().positive('El precio debe ser mayor a 0').optional(),
  photoUrl: z.string().optional(),
  // Nota del servicio: queda en la ficha del cliente.
  note: z.string().trim().max(500, 'Máximo 500 caracteres').optional(),
  appointmentId: z.string().uuid('Turno inválido').optional(),
  paymentMethod: z.enum(['CASH', 'TRANSFER', 'CARD']).optional(),
  // Propina: opcional (0 por defecto), va entera al barbero. Si falta el medio de
  // pago de una propina > 0 se asume efectivo.
  tipAmount: z.number().int('La propina debe ser un monto entero').min(0, 'La propina no puede ser negativa').max(10_000_000).optional(),
  tipPaymentMethod: z.enum(['CASH', 'TRANSFER', 'CARD']).optional(),
  cutAt: z.string().regex(dateRegex, 'Fecha inválida (YYYY-MM-DD)').optional(),
}).superRefine((value, ctx) => {
  const campos = [
    { key: 'firstName', value: value.firstName?.trim(), message: 'El nombre es requerido' },
    { key: 'lastName', value: value.lastName?.trim(), message: 'El apellido es requerido' },
    { key: 'phone', value: value.phone?.trim(), message: 'Teléfono inválido' },
  ];
  if (!campos.some((c) => c.value)) return;
  for (const campo of campos) {
    if (!campo.value || (campo.key === 'phone' && campo.value.length < 6)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [campo.key], message: campo.message });
    }
  }
});

export type CreateCutInput = z.infer<typeof createCutSchema>;

export const cutHistoryQuerySchema = paginationQuerySchema.merge(dateRangeQuerySchema);

export type CutHistoryQuery = z.infer<typeof cutHistoryQuerySchema>;
