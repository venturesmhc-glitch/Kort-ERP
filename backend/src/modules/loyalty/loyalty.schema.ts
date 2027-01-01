import { z } from 'zod';

export const redeemLoyaltyPointsSchema = z.object({
  points: z.number().int().min(1, 'Ingresá una cantidad de puntos válida'),
});

export type RedeemLoyaltyPointsInput = z.infer<typeof redeemLoyaltyPointsSchema>;
