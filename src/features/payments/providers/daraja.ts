import type { PaymentMethod, PaymentProviderName } from '@prisma/client';
import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { kv } from '@/lib/redis';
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

const TOKEN_KEY = `hh:${env.APP_ENV}:mpesa:token`;

export function darajaTimestamp(now: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}`;
}

export function buildStkPassword(shortcode: string, passkey: string, timestamp: string): string {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
}

/**
 * 05 §5.2 — first hop of x-forwarded-for must be allowlisted. Empty allowlist = allow (fake mode).
 * Reads `process.env` directly (not the frozen `env` singleton) so tests can flip the allowlist
 * per case without a fresh module load.
 */
export function isAllowedDarajaIp(forwardedFor: string | null, allowed: string): boolean {
  const list = allowed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) return true;
  const first = forwardedFor?.split(',')[0]?.trim();
  return first !== undefined && first !== '' && list.includes(first);
}

interface StkCallback {
  MerchantRequestID?: string;
  CheckoutRequestID?: string;
  ResultCode?: number;
  ResultDesc?: string;
  CallbackMetadata?: { Item?: { Name?: string; Value?: string | number }[] };
}

function metaValue(cb: StkCallback, name: string): string | number | undefined {
  return cb.CallbackMetadata?.Item?.find((i) => i.Name === name)?.Value;
}

export function parseDarajaCallback(body: unknown): WebhookVerification {
  const cb = (body as { Body?: { stkCallback?: StkCallback } } | null)?.Body?.stkCallback;
  if (!cb || typeof cb.CheckoutRequestID !== 'string' || typeof cb.ResultCode !== 'number') {
    return { ok: false, providerEventId: '', type: 'stkCallback', payload: body };
  }
  const code = cb.ResultCode;
  const status: WebhookVerification['status'] =
    code === 0 ? 'SUCCEEDED' : code === 1032 ? 'CANCELLED' : 'FAILED';
  const amount = metaValue(cb, 'Amount');
  const receiptNumber = metaValue(cb, 'MpesaReceiptNumber');
  return {
    ok: true,
    providerEventId: `${cb.CheckoutRequestID}:${code}`,
    type: 'stkCallback',
    providerRef: cb.CheckoutRequestID,
    status,
    // Daraja reports KES in major units; the KES minor exponent is 2.
    amountMinor:
      status === 'SUCCEEDED' && amount !== undefined ? Math.round(Number(amount) * 100) : undefined,
    currency: status === 'SUCCEEDED' ? 'KES' : undefined,
    receiptNumber: typeof receiptNumber === 'string' ? receiptNumber : undefined,
    failureCode: code === 0 ? undefined : String(code),
    failureMessage: code === 0 ? undefined : cb.ResultDesc,
    payload: body,
  };
}

async function accessToken(): Promise<string> {
  const cached = await kv.get<string>(TOKEN_KEY);
  if (cached) return cached;
  const key = env.MPESA_CONSUMER_KEY;
  const secret = env.MPESA_CONSUMER_SECRET;
  if (!key || !secret)
    throw new AppError('PAYMENT_PROVIDER_UNREACHABLE', 'Daraja is not configured', undefined, 503);
  const res = await fetchJson<{ access_token?: string }>(
    `${env.MPESA_BASE_URL}/oauth/v1/generate?grant_type=client_credentials`,
    {
      provider: 'daraja',
      method: 'GET',
      timeoutMs: 15_000,
      headers: { authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}` },
    },
  );
  if (!res.access_token)
    throw new AppError('PAYMENT_PROVIDER_UNREACHABLE', 'Daraja returned no access token', undefined, 502);
  await kv.set(TOKEN_KEY, res.access_token, 55 * 60);
  return res.access_token;
}

class DarajaProvider implements PaymentProvider {
  readonly name: PaymentProviderName = 'DARAJA';
  readonly methods: readonly PaymentMethod[] = ['MPESA'];

  async initiate(input: InitiatePaymentInput, _method: PaymentMethod): Promise<InitiatePaymentResult> {
    const shortcode = env.MPESA_SHORTCODE;
    const passkey = env.MPESA_PASSKEY;
    if (!shortcode || !passkey)
      throw new AppError('PAYMENT_PROVIDER_UNREACHABLE', 'Daraja is not configured', undefined, 503);
    const timestamp = darajaTimestamp(new Date());
    const msisdn = toProviderMsisdn(input.payerPhone ?? '');
    const token = await accessToken();
    const res = await fetchJson<{
      CheckoutRequestID?: string;
      MerchantRequestID?: string;
      ResponseCode?: string;
      errorMessage?: string;
      ResponseDescription?: string;
    }>(`${env.MPESA_BASE_URL}/mpesa/stkpush/v1/processrequest`, {
      provider: 'daraja',
      timeoutMs: 30_000,
      headers: { authorization: `Bearer ${token}` },
      body: {
        BusinessShortCode: shortcode,
        Password: buildStkPassword(shortcode, passkey, timestamp),
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: Math.round(input.amountMinor / 100), // Daraja takes whole KES
        PartyA: msisdn,
        PartyB: shortcode,
        PhoneNumber: msisdn,
        CallBackURL: env.MPESA_CALLBACK_URL ?? `${env.NEXT_PUBLIC_APP_URL}/api/webhooks/mpesa`,
        AccountReference: input.orderNumber,
        TransactionDesc: input.description.slice(0, 100),
      },
    });
    if (res.ResponseCode !== '0' || !res.CheckoutRequestID) {
      throw new AppError(
        'PAYMENT_PROVIDER_REJECTED',
        res.errorMessage ?? res.ResponseDescription ?? 'STK push rejected',
        { responseCode: res.ResponseCode },
        402,
      );
    }
    logger.info('daraja STK push accepted', {
      paymentId: input.paymentId,
      checkoutRequestId: res.CheckoutRequestID,
    });
    return { kind: 'push', providerRef: res.CheckoutRequestID, expiresInSeconds: 120 };
  }

  async verifyWebhook(req: Request): Promise<WebhookVerification> {
    if (!isAllowedDarajaIp(req.headers.get('x-forwarded-for'), process.env.MPESA_ALLOWED_IPS ?? '')) {
      logger.warn('daraja callback from a non-allowlisted IP', { ip: req.headers.get('x-forwarded-for') });
      return { ok: false, providerEventId: '', type: 'ip-rejected', payload: null };
    }
    const raw = await req.text(); // 11 §5: read the raw body exactly once
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, providerEventId: '', type: 'unparseable', payload: raw };
    }
    return parseDarajaCallback(parsed);
  }

  async queryStatus(payment: {
    providerRef: string | null;
    providerRequestId: string | null;
    id: string;
  }): Promise<ProviderPaymentStatus> {
    if (!payment.providerRef) return { status: 'UNKNOWN', raw: { reason: 'no CheckoutRequestID' } };
    const shortcode = env.MPESA_SHORTCODE;
    const passkey = env.MPESA_PASSKEY;
    if (!shortcode || !passkey)
      throw new AppError('PAYMENT_PROVIDER_UNREACHABLE', 'Daraja is not configured', undefined, 503);
    const timestamp = darajaTimestamp(new Date());
    const token = await accessToken();
    const res = await fetchJson<{ ResultCode?: string; ResultDesc?: string; errorCode?: string }>(
      `${env.MPESA_BASE_URL}/mpesa/stkpushquery/v1/query`,
      {
        provider: 'daraja',
        timeoutMs: 20_000,
        headers: { authorization: `Bearer ${token}` },
        body: {
          BusinessShortCode: shortcode,
          Password: buildStkPassword(shortcode, passkey, timestamp),
          Timestamp: timestamp,
          CheckoutRequestID: payment.providerRef,
        },
      },
    );
    // 500.001.1001 = "transaction is being processed" — still pending, not an error.
    if (res.errorCode === '500.001.1001')
      return { status: 'PENDING', providerRef: payment.providerRef, raw: res };
    switch (res.ResultCode) {
      case '0':
        return { status: 'SUCCEEDED', currency: 'KES', providerRef: payment.providerRef, raw: res };
      case '1032':
        return { status: 'CANCELLED', providerRef: payment.providerRef, raw: res };
      case undefined:
        return { status: 'UNKNOWN', providerRef: payment.providerRef, raw: res };
      default:
        return { status: 'FAILED', providerRef: payment.providerRef, raw: res };
    }
  }

  refund(_input: RefundInput): Promise<RefundResult> {
    return Promise.resolve({
      status: 'UNSUPPORTED',
      message: 'M-Pesa STK payments are reversed manually (B2C is not enabled)',
    });
  }
}

export const darajaProvider: PaymentProvider = new DarajaProvider();
