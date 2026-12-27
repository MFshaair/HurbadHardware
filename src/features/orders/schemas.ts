import { z } from 'zod';

export const getOrderSchema = z.object({
  orderNumber: z
    .string()
    .trim()
    .regex(/^HH-\d{6}-[A-Z2-7]{5}$/),
});

export const cancelMyOrderSchema = getOrderSchema.extend({
  reason: z.string().trim().min(3).max(300),
});
