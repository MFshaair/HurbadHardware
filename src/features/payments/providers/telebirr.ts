import { constants, createSign, createVerify } from 'node:crypto';
import type { PaymentMethod, PaymentProviderName } from '@prisma/client';
import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { kv } from '@/lib/redis';
import { fetchJson } from './http';
import type {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentProvider,
  ProviderPaymentStatus,
  RefundInput,
  RefundResult,
  WebhookVerification,
} from '../ports';

const TOKEN_KEY = `hh:${env.APP_ENV}:telebirr:token`;
const PSS_OPTIONS = {
  padding: constants.RSA_PKCS1_PSS_PADDING,
  saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
} as const;

/** 05 §5.3 — sorted `key=value` pairs joined by `&`, `biz_content` flattened, `sign`/`sign_type` excluded. */
export function buildSignContent(fields: Record<string, unknown>): string {
  const flat: [string, string][] = [];
  const push = (key: string, value: unknown) => {
    if (key === 'sign' || key === 'sign_type') return;
    if (value === null || value === undefined || value === '') return;
    flat.push([
      key,
      typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : JSON.stringify(value),
    ]);
  };
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'biz_content' && value !== null && typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) push(k, v);
    } else {
      push(key, value);
    }
  }
  return flat
    .sort(([a], [b]) => (a === b ? 0 : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
}

export function signRsaPss(content: string, privateKeyPem: string): string {
  const signer = createSign('sha256');
  signer.update(content, 'utf8');
  signer.end();
  return signer.sign({ key: privateKeyPem, ...PSS_OPTIONS }, 'base64');
}

export function verifyRsaPss(content: string, signature: string, publicKeyPem: string): boolean {
  try {
    const verifier = createVerify('sha256');
    verifier.update(content, 'utf8');
    verifier.end();
    return verifier.verify({ key: publicKeyPem, ...PSS_OPTIONS }, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}

function mapTradeStatus(status: string | undefined): 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'PENDING' {
  switch (status) {
    case 'Completed':
      return 'SUCCEEDED';
    case 'Failed':
      return 'FAILED';
    case 'Cancelled':
      return 'CANCELLED';
    default:
      return 'PENDING';
  }
}

export function parseTelebirrNotify(
  body: Record<string, unknown>,
  publicKeyPem: string,
): WebhookVerification {
  const sign = typeof body.sign === 'string' ? body.sign : '';
  const merchOrderId = typeof body.merch_order_id === 'string' ? body.merch_order_id : '';
  const tradeStatus = typeof body.trade_status === 'string' ? body.trade_status : undefined;
  if (sign === '' || merchOrderId === '') {
    return { ok: false, providerEventId: '', type: 'malformed', payload: body };
  }
  const { sign: _omit, ...unsigned } = body;
  if (!verifyRsaPss(buildSignContent(unsigned), sign, publicKeyPem)) {
    return {
      ok: false,
      providerEventId: `${merchOrderId}:${tradeStatus ?? 'unknown'}`,
      type: 'signature-invalid',
      payload: body,
    };
  }
  const status = mapTradeStatus(tradeStatus);
  const totalAmount = typeof body.total_amount === 'string' ? Number(body.total_amount) : undefined;
  return {
    ok: true,
    providerEventId: `${merchOrderId}:${tradeStatus}`,
    type: 'telebirr.notify',
    paymentId: merchOrderId,
    providerRef: typeof body.trade_no === 'string' ? body.trade_no : undefined,
    status,
    amountMinor:
      status === 'SUCCEEDED' && totalAmount !== undefined && Number.isFinite(totalAmount)
        ? Math.round(totalAmount * 100)
        : undefined,
    currency: status === 'SUCCEEDED' && body.trans_currency === 'ETB' ? 'ETB' : undefined,
    receiptNumber: typeof body.payment_order_id === 'string' ? body.payment_order_id : undefined,
    failureCode: status === 'FAILED' || status === 'CANCELLED' ? String(tradeStatus) : undefined,
    payload: body,
  };
}

function config() {
  const {
    TELEBIRR_APP_ID: appId,
    TELEBIRR_APP_KEY: appKey,
    TELEBIRR_MERCHANT_CODE: merchCode,
    TELEBIRR_PRIVATE_KEY: privateKey,
    TELEBIRR_PUBLIC_KEY: publicKey,
    TELEBIRR_BASE_URL: baseUrl,
  } = env;
  if (!appId || !appKey || !merchCode || !privateKey || !publicKey || !baseUrl) {
    throw new AppError('PAYMENT_PROVIDER_UNREACHABLE', 'Telebirr is not configured', undefined, 503);
  }
  return { appId, appKey, merchCode, privateKey, publicKey, baseUrl };
}

async function fabricToken(): Promise<string> {
  const cached = await kv.get<string>(TOKEN_KEY);
  if (cached) return cached;
  const c = config();
  const res = await fetchJson<{ token?: string }>(`${c.baseUrl}/payment/v1/token`, {
    provider: 'telebirr',
    timeoutMs: 15_000,
    headers: { 'X-APP-Key': c.appKey },
    body: { appSecret: c.appKey },
  });
  if (!res.token)
    throw new AppError('PAYMENT_PROVIDER_UNREACHABLE', 'Telebirr returned no fabric token', undefined, 502);
  await kv.set(TOKEN_KEY, res.token, 55 * 60);
  return res.token;
}

class TelebirrProvider implements PaymentProvider {
  readonly name: PaymentProviderName = 'TELEBIRR';
  readonly methods: readonly PaymentMethod[] = ['TELEBIRR'];

  async initiate(input: InitiatePaymentInput, _method: PaymentMethod): Promise<InitiatePaymentResult> {
    const c = config();
    const token = await fabricToken();
    const nonce = input.paymentId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const request = {
      nonce_str: nonce,
      method: 'payment.preorder',
      timestamp,
      version: '1.0',
      biz_content: {
        notify_url: env.TELEBIRR_NOTIFY_URL ?? `${env.NEXT_PUBLIC_APP_URL}/api/webhooks/telebirr`,
        trade_type: 'Checkout',
        appid: c.appId,
        merch_code: c.merchCode,
        merch_order_id: input.paymentId,
        title: input.description.slice(0, 100),
        total_amount: (input.amountMinor / 100).toFixed(2),
        trans_currency: 'ETB',
        timeout_express: '30m',
        payee_identifier: c.merchCode,
        payee_identifier_type: '04',
        payee_type: '5000',
        redirect_url: input.returnUrl,
      },
    };
    const signed = {
      ...request,
      sign_type: 'SHA256WithRSA',
      sign: signRsaPss(buildSignContent(request), c.privateKey),
    };

    const res = await fetchJson<{ biz_content?: { prepay_id?: string }; code?: string; msg?: string }>(
      `${c.baseUrl}/payment/v1/merchant/preOrder`,
      {
        provider: 'telebirr',
        timeoutMs: 30_000,
        headers: { 'X-APP-Key': c.appKey, Authorization: token },
        body: signed,
      },
    );
    const prepayId = res.biz_content?.prepay_id;
    if (!prepayId)
      throw new AppError(
        'PAYMENT_PROVIDER_REJECTED',
        res.msg ?? 'Telebirr preOrder rejected',
        { code: res.code },
        402,
      );

    // 05 §5.3 step 3 — the H5 gateway takes the same signed envelope as a query string.
    const query = new URLSearchParams({
      appid: c.appId,
      merch_code: c.merchCode,
      nonce_str: nonce,
      prepay_id: prepayId,
      timestamp,
      sign_type: 'SHA256WithRSA',
    });
    query.set('sign', signRsaPss(buildSignContent(Object.fromEntries(query)), c.privateKey));
    return {
      kind: 'redirect',
      providerRef: input.paymentId,
      checkoutUrl: `${c.baseUrl}/payment/web/paygate?${query.toString()}`,
      expiresInSeconds: 1_800,
    };
  }

  async verifyWebhook(req: Request): Promise<WebhookVerification> {
    const raw = await req.text(); // 11 §5: exactly one read of the raw body
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, providerEventId: '', type: 'unparseable', payload: raw };
    }
    if (parsed === null || typeof parsed !== 'object')
      return { ok: false, providerEventId: '', type: 'malformed', payload: parsed };
    const verification = parseTelebirrNotify(parsed as Record<string, unknown>, config().publicKey);
    if (!verification.ok) logger.warn('telebirr notify rejected', { type: verification.type });
    return verification;
  }

  async queryStatus(payment: {
    providerRef: string | null;
    providerRequestId: string | null;
    id: string;
  }): Promise<ProviderPaymentStatus> {
    const c = config();
    const token = await fabricToken();
    const request = {
      nonce_str: payment.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32),
      method: 'payment.queryorder',
      timestamp: String(Math.floor(Date.now() / 1000)),
      version: '1.0',
      biz_content: {
        appid: c.appId,
        merch_code: c.merchCode,
        merch_order_id: payment.providerRequestId ?? payment.id,
      },
    };
    const res = await fetchJson<{
      biz_content?: { trade_status?: string; total_amount?: string; trade_no?: string };
    }>(`${c.baseUrl}/payment/v1/merchant/queryOrder`, {
      provider: 'telebirr',
      timeoutMs: 20_000,
      headers: { 'X-APP-Key': c.appKey, Authorization: token },
      body: {
        ...request,
        sign_type: 'SHA256WithRSA',
        sign: signRsaPss(buildSignContent(request), c.privateKey),
      },
    });
    const tradeStatus = res.biz_content?.trade_status;
    const mapped = mapTradeStatus(tradeStatus);
    const amount = res.biz_content?.total_amount;
    return {
      status: tradeStatus === undefined ? 'UNKNOWN' : mapped,
      amountMinor: amount === undefined ? undefined : Math.round(Number(amount) * 100),
      currency: amount === undefined ? undefined : 'ETB',
      providerRef: res.biz_content?.trade_no ?? payment.providerRef ?? undefined,
      raw: res,
    };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    const c = config();
    const token = await fabricToken();
    const request = {
      nonce_str: input.refundId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32),
      method: 'payment.refund',
      timestamp: String(Math.floor(Date.now() / 1000)),
      version: '1.0',
      biz_content: {
        appid: c.appId,
        merch_code: c.merchCode,
        merch_order_id: input.paymentId,
        refund_order_id: input.refundId,
        refund_amount: (input.amountMinor / 100).toFixed(2),
        trans_currency: input.currency,
        refund_reason: input.reason.slice(0, 100),
      },
    };
    const res = await fetchJson<{ code?: string; msg?: string; biz_content?: { refund_no?: string } }>(
      `${c.baseUrl}/payment/v1/merchant/refund`,
      {
        provider: 'telebirr',
        timeoutMs: 30_000,
        headers: { 'X-APP-Key': c.appKey, Authorization: token },
        body: {
          ...request,
          sign_type: 'SHA256WithRSA',
          sign: signRsaPss(buildSignContent(request), c.privateKey),
        },
      },
    );
    if (res.code === '0' || res.biz_content?.refund_no)
      return { status: 'SUCCEEDED', providerRef: res.biz_content?.refund_no };
    return { status: 'FAILED', message: res.msg ?? 'Telebirr refund rejected' };
  }
}

export const telebirrProvider: PaymentProvider = new TelebirrProvider();
