import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Maximo ${max} caracteres`)
    .nullish()
    .transform((v) => (v ? v : null));

export const updateProfileSchema = z.object({
  birthDate: z
    .union([z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)'), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v ? v : null)),
  notes: optionalText(4000),
  preferences: optionalText(2000),
  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(20, 'Maximo 20 etiquetas')
    .default([])
    .transform((tags) => [...new Set(tags)]),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const uploadPhotoBodySchema = z.object({
  kind: z.enum(['BEFORE', 'AFTER', 'OTHER']).default('OTHER'),
  cutId: z.string().uuid('Corte invalido').optional(),
  note: optionalText(500),
});
export type UploadPhotoBody = z.infer<typeof uploadPhotoBodySchema>;

export const updateAestheticSchema = z.object({
  allergies: optionalText(4000),
  previousTreatments: optionalText(4000),
  contraindications: optionalText(4000),
  notes: optionalText(4000),
});
export type UpdateAestheticInput = z.infer<typeof updateAestheticSchema>;

export const uploadConsentBodySchema = z.object({
  treatment: z.string().trim().min(1, 'El tratamiento es requerido').max(120),
  signedAt: z.string().regex(dateRegex, 'Fecha invalida (YYYY-MM-DD)'),
});
export type UploadConsentBody = z.infer<typeof uploadConsentBodySchema>;

export const updateSettingsSchema = z.object({
  aestheticEnabled: z.boolean(),
});
