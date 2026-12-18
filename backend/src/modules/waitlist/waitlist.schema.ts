import { z } from 'zod';
import { WAITLIST_RANGES } from './waitlist.matching.js';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const rangeKeys = Object.keys(WAITLIST_RANGES) as [keyof typeof WAITLIST_RANGES, ...(keyof typeof WAITLIST_RANGES)[]];

export const createWaitlistEntrySchema = z.object({
  firstName: z.string().trim().min(1, 'El nombre es requerido'),
  lastName: z.string().trim().min(1, 'El apellido es requerido'),
  phone: z.string().trim().min(6, 'Telefono invalido'),
  tipoCorteId: z.string().uuid('Tipo de corte invalido'),
  // Opcional: sin profesional = "cualquiera".
  barberoId: z.string().uuid('Barbero invalido').optional(),
  date: z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)'),
  franja: z.enum(rangeKeys),
});

export const offerTokenParamSchema = z.object({
  token: z.string().min(16).max(128),
});

export type CreateWaitlistEntryInput = z.infer<typeof createWaitlistEntrySchema>;
