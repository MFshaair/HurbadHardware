import type { PaymentMethod, PaymentProviderName } from '@prisma/client';
import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { fetchJson } from './http';
import { toProviderMsisdn } from '../phone-rules';
import type {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentProvider,
  ProviderPaymentStatus,
  RefundInput,
  RefundResult,
  WebhookVerification,
} from '../ports';

interface WaafipayResponse {
  responseCode?: string;
  responseMsg?: string;
  params?: {
    transactionId?: string;
    state?: string;
    txAmount?: string;
    currency?: string;
    referenceId?: string;
  };
}

interface WaafipayCreds {
  merchantUid: string;
  apiUserId: string;
  apiKey: string;
}

function creds(): WaafipayCreds {
  const merchantUid = env.WAAFIPAY_MERCHANT_UID;
  const apiUserId = env.WAAFIPAY_API_USER_ID;
  const apiKey = env.WAAFIPAY_API_KEY;
  if (!merchantUid || !apiUserId || !apiKey) {
    throw new AppError('PAYMENT_PROVIDER_UNREACHABLE', 'WaafiPay is not configured', undefined, 503);
  }
  return { merchantUid, apiUserId, apiKey };
}

/** Minor units to the "1299.00" string WaafiPay expects (USD only, exponent 2). */
function amountString(amountMinor: number): string {
  return (amountMinor / 100).toFixed(2);
}

export function buildWaafipayPurchaseBody(input: InitiatePaymentInput, c: WaafipayCreds, now: Date) {
  return {
    schemaVersion: '1.0',
    requestId: input.paymentId,
    timestamp: now.toISOString(),
    channelName: 'WEB',
    serviceName: 'API_PURCHASE',
    serviceParams: {
      merchantUid: c.merchantUid,
      apiUserId: c.apiUserId,
      apiKey: c.apiKey,
      paymentMethod: 'MWALLET_ACCOUNT',
      payerInfo: { accountNo: toProviderMsisdn(input.payerPhone ?? '') },
      transactionInfo: {
        referenceId: input.orderNumber,
        invoiceId: input.paymentId,
        amount: amountString(input.amountMinor),
        currency: 'USD',
        description: input.description,
      },
    },
  };
}

export function mapWaafipayInitiate(body: WaafipayResponse, requestId: string): InitiatePaymentResult {
  if (body.responseCode === '2001') {
    return { kind: 'immediate', providerRef: body.params?.transactionId ?? requestId, status: 'SUCCEEDED' };
  }
  if (body.responseCode === '5310') {
    return { kind: 'push', providerRef: requestId, expiresInSeconds: 60 };
  }
  throw new AppError(
    'PAYMENT_PROVIDER_REJECTED',
    body.responseMsg ?? 'WaafiPay rejected the purchase',
    { responseCode: body.responseCode },
    402,
  );
}

export function mapWaafipayState(state: string | undefined): ProviderPaymentStatus['status'] {
  switch ((state ?? '').toUpperCase()) {
    case 'APPROVED':
    case 'PAID':
    case 'SUCCESS':
      return 'SUCCEEDED';
    case 'PENDING':
    case 'INITIATED':
      return 'PENDING';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'DECLINED':
    case 'FAILED':
      return 'FAILED';
    case 'EXPIRED':
      return 'EXPIRED';
    default:
      return 'UNKNOWN';
  }
}

class WaafipayProvider implements PaymentProvider {
  readonly name: PaymentProviderName = 'WAAFIPAY';
  readonly methods: readonly PaymentMethod[] = ['EVC_PLUS', 'EDAHAB'];

  async initiate(input: InitiatePaymentInput, _method: PaymentMethod): Promise<InitiatePaymentResult> {
    const body = buildWaafipayPurchaseBody(input, creds(), new Date());
    try {
      // API_PURCHASE blocks until the customer answers the USSD prompt (05 §5.1); 70 s ceiling
      // sits inside the pay page's maxDuration of 90 s.
      const res = await fetchJson<WaafipayResponse>(`${env.WAAFIPAY_BASE_URL}/asm`, {
        provider: 'waafipay',
        body,
        timeoutMs: 70_000,
      });
      return mapWaafipayInitiate(res, input.paymentId);
    } catch (e) {
      if (
        e instanceof AppError &&
        e.code === 'PAYMENT_PROVIDER_UNREACHABLE' &&
        (e.meta as { aborted?: boolean } | undefined)?.aborted
      ) {
        logger.warn('waafipay blocking call timed out — degrading to push', { paymentId: input.paymentId });
        return { kind: 'push', providerRef: input.paymentId, expiresInSeconds: 60 };
      }
      throw e;
    }
  }

  /** 05 §5.1: no reliable webhook for API_PURCHASE — polling and reconciliation own the outcome. */
  verifyWebhook(_req: Request): Promise<WebhookVerification> {
    return Promise.resolve({ ok: false, providerEventId: '', type: 'unsupported', payload: null });
  }

  async queryStatus(payment: {
    providerRef: string | null;
    providerRequestId: string | null;
    id: string;
  }): Promise<ProviderPaymentStatus> {
    const c = creds();
    const res = await fetchJson<WaafipayResponse>(`${env.WAAFIPAY_BASE_URL}/asm`, {
      provider: 'waafipay',
      timeoutMs: 20_000,
      body: {
        schemaVersion: '1.0',
        requestId: `q_${payment.id}`,
        timestamp: new Date().toISOString(),
        channelName: 'WEB',
        serviceName: 'API_GETTRANSACTIONINFO',
        serviceParams: {
          merchantUid: c.merchantUid,
          apiUserId: c.apiUserId,
          apiKey: c.apiKey,
          transactionInfo: {
            referenceId: payment.providerRef ?? payment.id,
            invoiceId: payment.providerRequestId ?? payment.id,
          },
        },
      },
    });
    const status = mapWaafipayState(res.params?.state);
    const txAmount = res.params?.txAmount;
    return {
      status,
      amountMinor: txAmount === undefined ? undefined : Math.round(Number(txAmount) * 100),
      currency: res.params?.currency === 'USD' ? 'USD' : undefined,
      providerRef: res.params?.transactionId ?? payment.providerRef ?? undefined,
      raw: res,
    };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    const c = creds();
    const res = await fetchJson<WaafipayResponse>(`${env.WAAFIPAY_BASE_URL}/asm`, {
      provider: 'waafipay',
      timeoutMs: 30_000,
      body: {
        schemaVersion: '1.0',
        requestId: input.refundId,
        timestamp: new Date().toISOString(),
        channelName: 'WEB',
        serviceName: 'API_REFUND',
        serviceParams: {
          merchantUid: c.merchantUid,
          apiUserId: c.apiUserId,
          apiKey: c.apiKey,
          transactionInfo: {
            transactionId: input.providerRef,
            amount: amountString(input.amountMinor),
            currency: input.currency,
            reason: input.reason,
          },
        },
      },
    });
    if (res.responseCode === '2001') return { status: 'SUCCEEDED', providerRef: res.params?.transactionId };
    return { status: 'FAILED', message: res.responseMsg ?? 'WaafiPay refund rejected' };
  }
}

export const waafipayProvider: PaymentProvider = new WaafipayProvider();
