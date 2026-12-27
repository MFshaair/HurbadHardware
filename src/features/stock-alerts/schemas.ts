import { z } from 'zod';

export const subscribeStockAlertSchema = z.object({
  variantId: z.string().min(1),
  phone: z.string().trim().min(7).max(20).optional(),
  email: z.email().trim().max(254).optional(),
});
