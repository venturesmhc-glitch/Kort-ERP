import { z } from 'zod';
import { DIGEST_TIME_REGEX } from './stock-alerts.calc.js';

export const updateStockAlertSettingsSchema = z.object({
  criticalEmailEnabled: z.boolean(),
  dailyDigestEnabled: z.boolean(),
  dailyDigestTime: z.string().regex(DIGEST_TIME_REGEX, 'Hora invalida (HH:MM)'),
});

export type UpdateStockAlertSettingsInput = z.infer<typeof updateStockAlertSettingsSchema>;
