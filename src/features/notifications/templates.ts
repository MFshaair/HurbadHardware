import type * as React from 'react';
import { type Locale, type NotificationTemplateKey } from '@prisma/client';
import { renderSms } from './sms-copy';
import { emailSubject } from '../../../emails/components/i18n';
import OrderConfirmedEmail from '../../../emails/order-confirmed';
import PaymentReceivedEmail from '../../../emails/payment-received';
import PaymentFailedEmail from '../../../emails/payment-failed';
import OrderShippedEmail from '../../../emails/order-shipped';
import OrderOutForDeliveryEmail from '../../../emails/order-out-for-delivery';
import OrderDeliveredEmail from '../../../emails/order-delivered';
import OrderCancelledEmail from '../../../emails/order-cancelled';
import RefundIssuedEmail from '../../../emails/refund-issued';
import BackInStockEmail from '../../../emails/back-in-stock';
import CartAbandonedEmail from '../../../emails/cart-abandoned';
import ReviewRequestEmail from '../../../emails/review-request';
import MagicLinkEmail from '../../../emails/magic-link';
import AccountDeletionEmail from '../../../emails/account-deletion';

export { renderSms };

export type TemplateVars = Record<string, string | number>;

export interface TemplateWhatsapp {
  contentSidEnv: string;
  variableOrder: readonly string[];
}

export interface TemplateEmail {
  subject: (vars: TemplateVars, locale: Locale) => string;
  // Each template component has its own, stricter Props shape; the registry is necessarily
  // heterogeneous, so `any` is the only type that lets every component satisfy this field.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  component: React.ComponentType<any>;
}

export interface TemplateDef {
  vars: readonly string[];
  whatsapp: TemplateWhatsapp | null;
  sms: (vars: TemplateVars, locale: Locale) => string;
  email: TemplateEmail | null;
  /** MARKETING templates (docs/flows/whatsapp-templates.md rules): WhatsApp requires whatsappOptIn, SMS requires smsOptIn, never more than once per entity */
  marketing: boolean;
}

const sms = (key: NotificationTemplateKey) => (vars: TemplateVars, locale: Locale) =>
  renderSms(key, vars, locale);
const subject = (key: NotificationTemplateKey) => (vars: TemplateVars, locale: Locale) =>
  emailSubject(key, vars, locale);

export const TEMPLATES: Record<NotificationTemplateKey, TemplateDef> = {
  OTP: {
    vars: ['code'],
    whatsapp: { contentSidEnv: 'TWILIO_TPL_OTP', variableOrder: ['code'] },
    sms: sms('OTP'),
    email: null,
    marketing: false,
  },
  ORDER_CONFIRMED: {
    vars: ['orderNumber', 'name', 'total', 'trackUrl'],
    whatsapp: {
      contentSidEnv: 'TWILIO_TPL_ORDER_CONFIRMED',
      variableOrder: ['orderNumber', 'name', 'total', 'trackUrl'],
    },
    sms: sms('ORDER_CONFIRMED'),
    email: { subject: subject('ORDER_CONFIRMED'), component: OrderConfirmedEmail },
    marketing: false,
  },
  PAYMENT_RECEIVED: {
    vars: ['orderNumber', 'amount', 'method', 'reference'],
    whatsapp: {
      contentSidEnv: 'TWILIO_TPL_PAYMENT_RECEIVED',
      variableOrder: ['orderNumber', 'amount', 'method', 'reference'],
    },
    sms: sms('PAYMENT_RECEIVED'),
    email: { subject: subject('PAYMENT_RECEIVED'), component: PaymentReceivedEmail },
    marketing: false,
  },
  PAYMENT_FAILED: {
    vars: ['orderNumber', 'retryUrl'],
    whatsapp: { contentSidEnv: 'TWILIO_TPL_PAYMENT_FAILED', variableOrder: ['orderNumber', 'retryUrl'] },
    sms: sms('PAYMENT_FAILED'),
    email: { subject: subject('PAYMENT_FAILED'), component: PaymentFailedEmail },
    marketing: false,
  },
  ORDER_SHIPPED: {
    vars: ['orderNumber', 'carrier', 'trackingNumber', 'trackUrl'],
    whatsapp: {
      contentSidEnv: 'TWILIO_TPL_ORDER_SHIPPED',
      variableOrder: ['orderNumber', 'carrier', 'trackingNumber', 'trackUrl'],
    },
    sms: sms('ORDER_SHIPPED'),
    email: { subject: subject('ORDER_SHIPPED'), component: OrderShippedEmail },
    marketing: false,
  },
  ORDER_OUT_FOR_DELIVERY: {
    vars: ['orderNumber', 'supportWhatsapp'],
    whatsapp: { contentSidEnv: 'TWILIO_TPL_ORDER_OFD', variableOrder: ['orderNumber', 'supportWhatsapp'] },
    sms: sms('ORDER_OUT_FOR_DELIVERY'),
    email: { subject: subject('ORDER_OUT_FOR_DELIVERY'), component: OrderOutForDeliveryEmail },
    marketing: false,
  },
  ORDER_DELIVERED: {
    vars: ['orderNumber', 'reviewUrl'],
    whatsapp: { contentSidEnv: 'TWILIO_TPL_ORDER_DELIVERED', variableOrder: ['orderNumber', 'reviewUrl'] },
    sms: sms('ORDER_DELIVERED'),
    email: { subject: subject('ORDER_DELIVERED'), component: OrderDeliveredEmail },
    marketing: false,
  },
  ORDER_CANCELLED: {
    vars: ['orderNumber', 'reason'],
    whatsapp: { contentSidEnv: 'TWILIO_TPL_ORDER_CANCELLED', variableOrder: ['orderNumber', 'reason'] },
    sms: sms('ORDER_CANCELLED'),
    email: { subject: subject('ORDER_CANCELLED'), component: OrderCancelledEmail },
    marketing: false,
  },
  REFUND_ISSUED: {
    vars: ['orderNumber', 'amount', 'method'],
    whatsapp: {
      contentSidEnv: 'TWILIO_TPL_REFUND_ISSUED',
      variableOrder: ['orderNumber', 'amount', 'method'],
    },
    sms: sms('REFUND_ISSUED'),
    email: { subject: subject('REFUND_ISSUED'), component: RefundIssuedEmail },
    marketing: false,
  },
  BACK_IN_STOCK: {
    vars: ['productName', 'productUrl'],
    whatsapp: { contentSidEnv: 'TWILIO_TPL_BACK_IN_STOCK', variableOrder: ['productName', 'productUrl'] },
    sms: sms('BACK_IN_STOCK'),
    email: { subject: subject('BACK_IN_STOCK'), component: BackInStockEmail },
    marketing: false,
  },
  CART_ABANDONED: {
    vars: ['name', 'itemCount', 'cartUrl'],
    whatsapp: { contentSidEnv: 'TWILIO_TPL_CART_ABANDONED', variableOrder: ['name', 'itemCount', 'cartUrl'] },
    sms: sms('CART_ABANDONED'),
    email: { subject: subject('CART_ABANDONED'), component: CartAbandonedEmail },
    marketing: true,
  },
  REVIEW_REQUEST: {
    vars: ['orderNumber', 'reviewUrl'],
    whatsapp: { contentSidEnv: 'TWILIO_TPL_REVIEW_REQUEST', variableOrder: ['orderNumber', 'reviewUrl'] },
    sms: sms('REVIEW_REQUEST'),
    email: { subject: subject('REVIEW_REQUEST'), component: ReviewRequestEmail },
    marketing: true,
  },
  MAGIC_LINK: {
    vars: ['url'],
    whatsapp: null,
    sms: sms('MAGIC_LINK'),
    email: { subject: subject('MAGIC_LINK'), component: MagicLinkEmail },
    marketing: false,
  },
  ACCOUNT_DELETION_SCHEDULED: {
    vars: ['date'],
    whatsapp: null,
    sms: sms('ACCOUNT_DELETION_SCHEDULED'),
    email: { subject: subject('ACCOUNT_DELETION_SCHEDULED'), component: AccountDeletionEmail },
    marketing: false,
  },
};

/** Templates that never go by email (06 §2). */
export const EMAIL_EXCLUDED: ReadonlySet<NotificationTemplateKey> = new Set(['OTP']);
/** Templates that only go by email (06 §2). */
export const EMAIL_ONLY: ReadonlySet<NotificationTemplateKey> = new Set(['MAGIC_LINK']);

export function whatsappContentSid(key: NotificationTemplateKey, locale: Locale): string | null {
  const def = TEMPLATES[key].whatsapp;
  if (!def) return null;
  const raw = process.env[def.contentSidEnv];
  if (!raw) return null;
  try {
    const map = JSON.parse(raw) as Partial<Record<Locale, string>>;
    return map[locale] ?? map.en ?? null;
  } catch {
    return null;
  }
}

export function whatsappVariables(key: NotificationTemplateKey, vars: TemplateVars): Record<string, string> {
  const def = TEMPLATES[key].whatsapp;
  if (!def) return {};
  const out: Record<string, string> = {};
  def.variableOrder.forEach((name, i) => {
    out[String(i + 1)] = String(vars[name] ?? '');
  });
  return out;
}
