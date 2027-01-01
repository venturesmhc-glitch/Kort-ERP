import { z } from 'zod';
import { businessDayEnd, businessDayStart } from '../../utils/businessTime.js';

const DISCOUNT_TYPES = ['PERCENTAGE', 'FIXED_AMOUNT', 'ITEM_PERCENTAGE', 'ITEM_FIXED_AMOUNT'] as const;
const DISCOUNT_SCOPES = ['MERCH', 'CORTES', 'BOTH'] as const;

const codeSchema = z
  .string()
  .trim()
  .min(3, 'El codigo debe tener al menos 3 caracteres')
  .max(20, 'El codigo no puede superar los 20 caracteres')
  .regex(/^[a-zA-Z0-9]+$/, 'El codigo solo puede contener letras y numeros')
  .transform((value) => value.toUpperCase());

// La vigencia se elige por dia ("YYYY-MM-DD") y vale completa en hora del
// negocio: desde las 00:00 del primer dia hasta el final del ultimo. null = sin
// limite (al editar, borra la fecha que tenia).
const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener formato YYYY-MM-DD');
const validFromSchema = daySchema.transform(businessDayStart).nullable();
const validUntilSchema = daySchema.transform(businessDayEnd).nullable();

// Los limites opcionales aceptan null = sin limite; al editar, omitirlos los
// deja como estaban.
export const createDiscountSchema = z.object({
  code: codeSchema.optional(),
  name: z.string().min(1, 'El nombre es requerido'),
  type: z.enum(DISCOUNT_TYPES),
  scope: z.enum(DISCOUNT_SCOPES).optional(),
  value: z.number().int().positive('El valor debe ser mayor a 0'),
  maxDiscountAmount: z.number().int().positive('El tope debe ser mayor a 0').nullable().optional(),
  minOrderAmount: z.number().int().positive('El monto minimo debe ser mayor a 0').nullable().optional(),
  maxUses: z.number().int().positive('Los usos maximos deben ser mayor a 0').nullable().optional(),
  maxUsesPerUser: z.number().int().positive('Los usos por cliente deben ser mayor a 0').nullable().optional(),
  applicableItems: z.array(z.string().uuid('Articulo invalido')).optional(),
  applicableCategories: z.array(z.string().uuid('Categoria invalida')).optional(),
  validFrom: validFromSchema.optional(),
  validUntil: validUntilSchema.optional(),
  isActive: z.boolean().optional(),
});

// Whitelist explicita de campos editables: mismos campos que la creacion, sin
// tocar id/code generado/usesCount/deletedAt/timestamps.
export const updateDiscountSchema = createDiscountSchema.partial();

const validateItemSchema = z.object({
  articleId: z.string().uuid('Articulo invalido'),
  quantity: z.number().int().positive('La cantidad debe ser mayor a 0'),
});

const validateCorteSchema = z.object({
  tipoCorteId: z.string().uuid('Tipo de corte invalido'),
});

// items (carrito de Merch), merchSaleId (pedido de merch ya confirmado, ver
// wizard de turnos: "ver mercancia" antes de confirmar) y corte (turno) son
// independientes entre si: el llamador puede mandar cualquier combinacion
// (ver discounts.service.ts validateDiscount, que evalua cada parte por
// separado segun el scope del cupon). items y merchSaleId son alternativas
// para el mismo proposito (previsualizar el descuento en merch) - items para
// un carrito que todavia no se confirmo (Ventas POS), merchSaleId para un
// pedido ya persistido (wizard de turnos, evita resendear el carrito y
// recalcula siempre desde los datos guardados).
export const validateDiscountSchema = z
  .object({
    code: z.string().trim().min(1, 'El codigo es requerido'),
    items: z.array(validateItemSchema).optional(),
    merchSaleId: z.string().uuid('Pedido invalido').optional(),
    corte: validateCorteSchema.optional(),
    // Para avisar antes de confirmar si el cupon tiene limite por cliente.
    clientPhone: z.string().trim().min(1).optional(),
  })
  .refine((data) => (data.items && data.items.length > 0) || data.merchSaleId || data.corte, {
    message: 'Agrega al menos un articulo o un tipo de corte',
    path: ['items'],
  });

export type CreateDiscountInput = z.infer<typeof createDiscountSchema>;
export type UpdateDiscountInput = z.infer<typeof updateDiscountSchema>;
export type ValidateDiscountInput = z.infer<typeof validateDiscountSchema>;
