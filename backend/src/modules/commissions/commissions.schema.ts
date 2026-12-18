import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const day = z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)');
const percent = z.number().min(0, 'El porcentaje no puede ser negativo').max(100, 'El porcentaje no puede superar 100');

export const liquidationQuerySchema = z
  .object({
    desde: day,
    hasta: day,
    barberoId: z.string().uuid('Barbero invalido').optional(),
  })
  .refine((q) => q.desde <= q.hasta, { message: 'La fecha "desde" no puede ser posterior a "hasta"', path: ['desde'] });

export const exportLiquidationQuerySchema = liquidationQuerySchema.and(
  z.object({ format: z.enum(['xlsx', 'pdf']).default('xlsx') })
);

export const closeLiquidationSchema = z
  .object({
    barberoId: z.string().uuid('Barbero invalido'),
    desde: day,
    hasta: day,
  })
  .refine((q) => q.desde <= q.hasta, { message: 'La fecha "desde" no puede ser posterior a "hasta"', path: ['desde'] });

export const updateCommissionSchema = z.object({
  servicePercent: percent,
  productPercent: percent,
  exceptions: z
    .array(z.object({ tipoCorteId: z.string().uuid('Tipo de corte invalido'), percent }))
    .max(200)
    .default([]),
});

export type LiquidationQuery = z.infer<typeof liquidationQuerySchema>;
export type CloseLiquidationInput = z.infer<typeof closeLiquidationSchema>;
export type UpdateCommissionInput = z.infer<typeof updateCommissionSchema>;
