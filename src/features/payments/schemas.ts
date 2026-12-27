import { z } from 'zod';

export const retryPaymentSchema = z.object({
  orderId: z.cuid2(),
  paymentMethod: z.enum(['EVC_PLUS', 'EDAHAB', 'MPESA', 'TELEBIRR', 'CARD', 'COD']),
  payerPhone: z.string().trim().max(20).optional(),
});

export const pollPaymentStatusSchema = z.object({ paymentId: z.cuid2() });
