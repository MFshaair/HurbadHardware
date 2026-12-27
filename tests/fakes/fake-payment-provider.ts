import type { PaymentMethod, PaymentProviderName } from '@prisma/client';
import type {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentProvider,
  ProviderPaymentStatus,
  RefundInput,
  RefundResult,
  WebhookVerification,
} from '@/features/payments/ports';
import { appUrl } from '@/lib/env';

type Scripted =
  'IMMEDIATE_SUCCESS' | 'PUSH_THEN_SUCCESS' | 'PUSH_THEN_FAIL' | 'PUSH_NEVER' | 'REDIRECT' | 'COD';

/** Suffix conventions from 05 §5.6 — the e2e journeys rely on these exact endings. */
function scriptFor(input: InitiatePaymentInput, method: PaymentMethod): Scripted {
  if (method === 'COD') return 'COD';
  if (input.customer.name.toUpperCase().includes('REDIRECT') || method === 'CARD' || method === 'TELEBIRR')
    return 'REDIRECT';
  const phone = input.payerPhone ?? '';
  if (phone.endsWith('0000')) return 'IMMEDIATE_SUCCESS';
  if (phone.endsWith('1111')) return 'PUSH_THEN_SUCCESS';
  if (phone.endsWith('2222')) return 'PUSH_THEN_FAIL';
  if (phone.endsWith('3333')) return 'PUSH_NEVER';
  return 'PUSH_THEN_SUCCESS';
}

export class FakePaymentProvider implements PaymentProvider {
  readonly name: PaymentProviderName = 'INTERNAL';
  readonly methods: readonly PaymentMethod[] = ['EVC_PLUS', 'EDAHAB', 'MPESA', 'TELEBIRR', 'CARD', 'COD'];

  /** paymentId → scripted behaviour, so `queryStatus` can resolve what `initiate` promised. */
  private readonly scripts = new Map<string, Scripted>();
  /** paymentId → status forced by the /__fake/checkout page or a test. */
  private readonly overrides = new Map<string, ProviderPaymentStatus['status']>();

  reset(): void {
    this.scripts.clear();
    this.overrides.clear();
  }

  /** Used by `/__fake/checkout` Pay / Fail buttons and by integration tests. */
  force(paymentId: string, status: ProviderPaymentStatus['status']): void {
    this.overrides.set(paymentId, status);
  }

  async initiate(input: InitiatePaymentInput, method: PaymentMethod): Promise<InitiatePaymentResult> {
    const script = scriptFor(input, method);
    this.scripts.set(input.paymentId, script);
    switch (script) {
      case 'COD':
        return { kind: 'immediate', providerRef: input.paymentId, status: 'PENDING' };
      case 'IMMEDIATE_SUCCESS':
        return { kind: 'immediate', providerRef: `fake_${input.paymentId}`, status: 'SUCCEEDED' };
      case 'REDIRECT':
        return {
          kind: 'redirect',
          providerRef: input.paymentId,
          expiresInSeconds: 900,
          checkoutUrl: `${appUrl()}/__fake/checkout?paymentId=${input.paymentId}&returnUrl=${encodeURIComponent(input.returnUrl)}`,
        };
      default:
        return {
          kind: 'push',
          providerRef: `fake_${input.paymentId}`,
          expiresInSeconds: 120,
          instructions: 'Confirm on your phone',
        };
    }
  }

  async verifyWebhook(req: Request): Promise<WebhookVerification> {
    const payload = (await req.json()) as {
      paymentId?: string;
      status?: WebhookVerification['status'];
      amountMinor?: number;
      currency?: WebhookVerification['currency'];
      eventId?: string;
    };
    const ok = typeof payload.paymentId === 'string' && typeof payload.status === 'string';
    return {
      ok,
      providerEventId: payload.eventId ?? `fake:${payload.paymentId}:${payload.status}`,
      type: 'fake.payment',
      paymentId: payload.paymentId,
      providerRef: payload.paymentId ? `fake_${payload.paymentId}` : undefined,
      status: payload.status,
      amountMinor: payload.amountMinor,
      currency: payload.currency,
      receiptNumber:
        payload.status === 'SUCCEEDED' ? `FAKE-${payload.paymentId?.slice(-6).toUpperCase()}` : undefined,
      payload,
    };
  }

  async queryStatus(payment: {
    providerRef: string | null;
    providerRequestId: string | null;
    id: string;
  }): Promise<ProviderPaymentStatus> {
    const forced = this.overrides.get(payment.id);
    if (forced)
      return { status: forced, providerRef: payment.providerRef ?? `fake_${payment.id}`, raw: { forced } };
    switch (this.scripts.get(payment.id)) {
      case 'IMMEDIATE_SUCCESS':
      case 'PUSH_THEN_SUCCESS':
        return {
          status: 'SUCCEEDED',
          providerRef: payment.providerRef ?? `fake_${payment.id}`,
          raw: { scripted: true },
        };
      case 'PUSH_THEN_FAIL':
        return {
          status: 'FAILED',
          providerRef: payment.providerRef ?? `fake_${payment.id}`,
          raw: { scripted: true },
        };
      case 'PUSH_NEVER':
        return {
          status: 'PENDING',
          providerRef: payment.providerRef ?? `fake_${payment.id}`,
          raw: { scripted: true },
        };
      case 'COD':
        return { status: 'PENDING', providerRef: payment.id, raw: { cod: true } };
      default:
        return { status: 'UNKNOWN', raw: { unknownPayment: payment.id } };
    }
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    if (input.reason.includes('UNSUPPORTED'))
      return { status: 'UNSUPPORTED', message: 'scripted unsupported' };
    return { status: 'SUCCEEDED', providerRef: `fake_refund_${input.refundId}` };
  }
}

export const fakePaymentProvider = new FakePaymentProvider();
export function resetFakePaymentProvider(): void {
  fakePaymentProvider.reset();
}
