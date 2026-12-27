import type { PaymentMethod, PaymentProviderName } from '@prisma/client';
import type {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentProvider,
  ProviderPaymentStatus,
  RefundInput,
  RefundResult,
  WebhookVerification,
} from '../ports';

/** 05 §5.5 — no external call; the order is confirmed and the payment stays PENDING until capture. */
class CodProvider implements PaymentProvider {
  readonly name: PaymentProviderName = 'INTERNAL';
  readonly methods: readonly PaymentMethod[] = ['COD'];

  initiate(input: InitiatePaymentInput, _method: PaymentMethod): Promise<InitiatePaymentResult> {
    return Promise.resolve({ kind: 'immediate', providerRef: input.paymentId, status: 'PENDING' });
  }

  verifyWebhook(_req: Request): Promise<WebhookVerification> {
    return Promise.resolve({ ok: false, providerEventId: '', type: 'unsupported', payload: null });
  }

  queryStatus(payment: {
    providerRef: string | null;
    providerRequestId: string | null;
    id: string;
  }): Promise<ProviderPaymentStatus> {
    return Promise.resolve({
      status: 'PENDING',
      providerRef: payment.providerRef ?? payment.id,
      raw: { cod: true },
    });
  }

  refund(_input: RefundInput): Promise<RefundResult> {
    return Promise.resolve({ status: 'UNSUPPORTED', message: 'Cash refunds are handled outside the system' });
  }
}

export const codProvider: PaymentProvider = new CodProvider();
