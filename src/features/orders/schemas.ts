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

export const adminListOrdersSchema = z.object({
  status: z
    .enum([
      'PENDING_PAYMENT',
      'CONFIRMED',
      'PROCESSING',
      'SHIPPED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'CANCELLED',
      'REFUNDED',
      'PAYMENT_FAILED',
    ])
    .optional(),
  q: z.string().trim().max(80).optional(),
  country: z.enum(['SO', 'KE', 'ET', 'DJ', 'UG']).optional(),
  method: z.enum(['EVC_PLUS', 'EDAHAB', 'MPESA', 'TELEBIRR', 'CARD', 'COD']).optional(),
  dateFrom: z.iso.datetime().optional(),
  dateTo: z.iso.datetime().optional(),
  page: z.number().int().min(1).default(1),
});
export type AdminListOrdersInput = z.infer<typeof adminListOrdersSchema>;
