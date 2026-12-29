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

const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
  'PAYMENT_FAILED',
] as const;

export const adminTransitionOrderSchema = z.object({
  orderId: z.cuid2(),
  to: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(500).optional(),
});

export const addShipmentSchema = z.object({
  orderId: z.cuid2(),
  carrierName: z.string().trim().min(1).max(80),
  trackingNumber: z.string().trim().max(80).nullable().optional(),
  trackingUrl: z.url().max(300).nullable().optional(),
});

export const SHIPMENT_EVENT_STATUSES = [
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED_ATTEMPT',
] as const;
export const addShipmentEventSchema = z.object({
  shipmentId: z.cuid2(),
  status: z.enum(SHIPMENT_EVENT_STATUSES),
  description: z.string().trim().max(300).optional(),
  location: z.string().trim().max(120).optional(),
  occurredAt: z.iso.datetime().optional(),
});

export const setSerialsSchema = z
  .object({
    orderItemId: z.cuid2(),
    serialNumbers: z.array(z.string().trim().min(1).max(60)).max(100),
  })
  .superRefine((input, ctx) => {
    if (new Set(input.serialNumbers).size !== input.serialNumbers.length) {
      ctx.addIssue({ code: 'custom', path: ['serialNumbers'], message: 'Serial numbers must be unique' });
    }
  });

export const addInternalNoteSchema = z.object({
  orderId: z.cuid2(),
  note: z.string().trim().min(1).max(1000),
});
export const captureCodSchema = z.object({ orderId: z.cuid2() });
export const requestRefundSchema = z.object({
  orderId: z.cuid2(),
  paymentId: z.cuid2(),
  amountUsdCents: z.number().int().min(1),
  reason: z.string().trim().min(3).max(300),
  restock: z.boolean(),
});
export const markRefundManualSchema = z.object({
  refundId: z.cuid2(),
  manualReference: z.string().trim().min(1).max(120),
});
