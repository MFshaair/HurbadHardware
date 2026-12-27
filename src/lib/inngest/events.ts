import { z } from 'zod';
import { NotificationTemplateKey, NotificationChannel, Locale } from '@prisma/client';

/**
 * `order/cancelled` is appended beyond the plan's list: `src/features/orders/events.ts`
 * (Phase 3) already emits it via its `DomainEventName` union, whose signature must not change
 * (RECONCILIATION precedence: adapt the plan to the existing export, don't rename it).
 */
export const EVENT_NAMES = [
  'notification/requested',
  'order/paid',
  'order/confirmed',
  'order/delivered',
  'order/cancelled',
  'inventory/restocked',
  'currency/refresh-requested',
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

export const notificationRequestedSchema = z.object({
  templateKey: z.enum(NotificationTemplateKey),
  userId: z.string().optional(),
  phone: z.string().optional(),
  email: z.email().optional(),
  locale: z.enum(Locale),
  vars: z.record(z.string(), z.union([z.string(), z.number()])),
  dedupeKey: z.string().min(3).max(200),
  channelOverride: z.enum(NotificationChannel).optional(),
  /** set by webhooks when re-dispatching a failed WhatsApp as SMS */
  orderId: z.string().optional(),
});
export type NotificationRequestedData = z.infer<typeof notificationRequestedSchema>;

export const orderEventSchema = z.object({ orderId: z.string(), orderNumber: z.string() });
export const inventoryRestockedSchema = z.object({
  variantId: z.string(),
  warehouseId: z.string(),
  available: z.number().int(),
});
export const currencyRefreshRequestedSchema = z.object({ requestedBy: z.string().nullable() });

// Inngest's EventSchemas().fromRecord<T>() requires T to structurally allow an index signature,
// which an `interface` here does not provide.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type Events = {
  'notification/requested': { data: NotificationRequestedData };
  'order/paid': { data: z.infer<typeof orderEventSchema> };
  'order/confirmed': { data: z.infer<typeof orderEventSchema> };
  'order/delivered': { data: z.infer<typeof orderEventSchema> };
  'order/cancelled': { data: z.infer<typeof orderEventSchema> };
  'inventory/restocked': { data: z.infer<typeof inventoryRestockedSchema> };
  'currency/refresh-requested': { data: z.infer<typeof currencyRefreshRequestedSchema> };
};
