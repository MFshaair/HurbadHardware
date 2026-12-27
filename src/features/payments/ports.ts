import type { CurrencyCode, PaymentMethod, PaymentProviderName } from '@prisma/client';

export interface InitiatePaymentInput {
  paymentId: string; // our Payment.id — used as idempotency key / reference
  orderNumber: string;
  amountMinor: number;
  currency: CurrencyCode;
  payerPhone?: string; // E.164, required for EVC_PLUS, EDAHAB, MPESA
  customer: { name: string; email?: string; phone: string };
  locale: 'en' | 'so';
  returnUrl: string; // absolute, for redirect providers
  description: string; // "Hurbad Hardware order HH-260910-ABCDE"
}

export type InitiatePaymentResult =
  | { kind: 'push'; providerRef: string; expiresInSeconds: number; instructions?: string }
  | { kind: 'redirect'; providerRef: string; checkoutUrl: string; expiresInSeconds: number }
  | { kind: 'immediate'; providerRef: string; status: 'SUCCEEDED' | 'PENDING' };

export interface WebhookVerification {
  ok: boolean;
  providerEventId: string;
  type: string;
  providerRef?: string;
  paymentId?: string;
  status?: 'SUCCEEDED' | 'FAILED' | 'PENDING' | 'CANCELLED';
  amountMinor?: number;
  currency?: CurrencyCode;
  receiptNumber?: string;
  failureCode?: string;
  failureMessage?: string;
  payload: unknown;
}

export interface ProviderPaymentStatus {
  status: 'SUCCEEDED' | 'FAILED' | 'PENDING' | 'CANCELLED' | 'EXPIRED' | 'UNKNOWN';
  amountMinor?: number;
  currency?: CurrencyCode;
  providerRef?: string;
  raw: unknown;
}

export interface RefundInput {
  paymentId: string;
  providerRef: string;
  amountMinor: number;
  currency: CurrencyCode;
  reason: string;
  refundId: string;
}
export interface RefundResult {
  status: 'SUCCEEDED' | 'PENDING' | 'FAILED' | 'UNSUPPORTED';
  providerRef?: string;
  message?: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  readonly methods: readonly PaymentMethod[];
  initiate(input: InitiatePaymentInput, method: PaymentMethod): Promise<InitiatePaymentResult>;
  verifyWebhook(req: Request): Promise<WebhookVerification>;
  queryStatus(payment: {
    providerRef: string | null;
    providerRequestId: string | null;
    id: string;
  }): Promise<ProviderPaymentStatus>;
  refund?(input: RefundInput): Promise<RefundResult>;
}
