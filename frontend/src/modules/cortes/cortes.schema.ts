import { z } from 'zod';

export const corteFormSchema = z.object({
  // El cliente es opcional (corte "al paso"); si se carga tiene que estar completo.
  clienteNombre: z.string().default(''),
  clienteApellido: z.string().default(''),
  clienteTelefono: z.string().default(''),
  barberoId: z.string().min(1, 'Selecciona un barbero'),
  barberoNombre: z.string().min(1),
  tipoCorteId: z.string().min(1, 'Selecciona un tipo de corte'),
  tipoCorteNombre: z.string().min(1),
  precio: z.coerce.number().positive('El precio debe ser mayor a 0'),
  fecha: z.string().min(1, 'La fecha es requerida'),
  appointmentId: z.string().optional(),
  metodoPago: z.enum(['CASH', 'TRANSFER', 'CARD']).default('CASH'),
  // Nota del servicio: queda en la ficha del cliente.
  nota: z.string().trim().max(500, 'Maximo 500 caracteres').default(''),
  propina: z.coerce.number().int().min(0, 'La propina no puede ser negativa').default(0),
  propinaMetodo: z.enum(['CASH', 'TRANSFER', 'CARD']).default('CASH'),
});

export type CorteFormValues = z.infer<typeof corteFormSchema>;
