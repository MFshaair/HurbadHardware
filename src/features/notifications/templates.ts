import type { NotificationTemplateKey } from '@prisma/client';

/**
 * Minimal registry: only `vars` per key, enough for `requestNotification` to validate its input.
 * Task 2 completes this with `whatsapp`, `sms` and `email` per `06-notifications.md §3`.
 */
export const TEMPLATES: Record<NotificationTemplateKey, { vars: readonly string[] }> = {
  OTP: { vars: ['code'] },
  ORDER_CONFIRMED: { vars: ['orderNumber', 'name', 'total', 'trackUrl'] },
  PAYMENT_RECEIVED: { vars: ['orderNumber', 'amount', 'method', 'reference'] },
  PAYMENT_FAILED: { vars: ['orderNumber', 'retryUrl'] },
  ORDER_SHIPPED: { vars: ['orderNumber', 'carrier', 'trackingNumber', 'trackUrl'] },
  ORDER_OUT_FOR_DELIVERY: { vars: ['orderNumber', 'supportWhatsapp'] },
  ORDER_DELIVERED: { vars: ['orderNumber', 'reviewUrl'] },
  ORDER_CANCELLED: { vars: ['orderNumber', 'reason'] },
  REFUND_ISSUED: { vars: ['orderNumber', 'amount', 'method'] },
  BACK_IN_STOCK: { vars: ['productName', 'productUrl'] },
  CART_ABANDONED: { vars: ['name', 'itemCount', 'cartUrl'] },
  REVIEW_REQUEST: { vars: ['orderNumber', 'reviewUrl'] },
  MAGIC_LINK: { vars: ['url'] },
  ACCOUNT_DELETION_SCHEDULED: { vars: ['date'] },
};
