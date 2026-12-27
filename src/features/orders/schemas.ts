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

export const listMyOrdersSchema = z.object({ page: z.coerce.number().int().min(1).default(1) });

export const trackOrderPublicSchema = getOrderSchema.extend({
  phone: z.string().trim().min(6).max(20),
});
