import Stripe from 'stripe';
import type { CurrencyCode, PaymentMethod, PaymentProviderName } from '@prisma/client';
import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import type {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentProvider,
  ProviderPaymentStatus,
  RefundInput,
  RefundResult,
  WebhookVerification,
} from '../ports';

/**
 * RECONCILIATION I1: Stripe Checkout replaces the plan's original Flutterwave adapter at this
 * same path/export. Built on the `stripe` npm package rather than the plan's literal
 * `verif-hash` + mandatory `/transactions/:id/verify` re-fetch — Stripe's webhook signature is
 * itself a cryptographic guarantee of the body (HMAC-SHA256 over `${timestamp}.${rawBody}` with
 * the webhook signing secret, checked by `stripe.webhooks.constructEvent`), so once that check
 * passes the event's own `amount_total`/`currency` are authoritative; there is no equivalent of
 * Flutterwave's weak header-only hash that would need a second trusted fetch to confirm the amount.
 */

let cachedClient: Stripe | null = null;

function stripeClient(): Stripe {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) throw new AppError('PAYMENT_PROVIDER_UNREACHABLE', 'Stripe is not configured', undefined, 503);
  cachedClient ??= new Stripe(key);
  return cachedClient;
}

/** Reads `process.env` directly (not the frozen `env` singleton) so tests can set it per case. */
function webhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret)
    throw new AppError(
      'PAYMENT_PROVIDER_UNREACHABLE',
      'Stripe webhook secret is not configured',
      undefined,
      503,
    );
  return secret;
}

function isCurrencyCode(value: string | null | undefined): value is Lowercase<CurrencyCode> {
  return value !== null && value !== undefined && ['usd', 'sos', 'kes', 'etb', 'djf', 'ugx'].includes(value);
}

function fromStripeCurrency(value: string | null | undefined): CurrencyCode | undefined {
  return isCurrencyCode(value) ? (value.toUpperCase() as CurrencyCode) : undefined;
}

/** Checkout Session `payment_status`/`status` → our provider-status vocabulary. */
export function mapCheckoutSessionStatus(session: {
  status?: Stripe.Checkout.Session['status'];
  payment_status?: Stripe.Checkout.Session['payment_status'];
}): NonNullable<WebhookVerification['status']> {
  if (session.payment_status === 'paid' || session.payment_status === 'no_payment_required')
    return 'SUCCEEDED';
  if (session.status === 'expired') return 'CANCELLED';
  return 'PENDING';
}

function paymentIntentId(session: Stripe.Checkout.Session): string | undefined {
  const pi = session.payment_intent;
  if (!pi) return undefined;
  return typeof pi === 'string' ? pi : pi.id;
}

/** Pure mapper from an already signature-verified Stripe event to our webhook contract. */
export function buildWebhookVerification(event: Stripe.Event): WebhookVerification {
  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.expired') {
    return { ok: false, providerEventId: event.id, type: event.type, payload: event };
  }
  const session = event.data.object;
  const paymentId = session.metadata?.paymentId ?? session.client_reference_id ?? undefined;
  const status = mapCheckoutSessionStatus(session);
  const currency = fromStripeCurrency(session.currency);
  return {
    ok: true,
    providerEventId: event.id,
    type: event.type,
    paymentId,
    providerRef: session.id,
    status,
    amountMinor: status === 'SUCCEEDED' ? (session.amount_total ?? undefined) : undefined,
    currency,
    receiptNumber: paymentIntentId(session),
    failureCode: status === 'CANCELLED' ? 'expired' : undefined,
    payload: event,
  };
}

class StripeProvider implements PaymentProvider {
  readonly name: PaymentProviderName = 'STRIPE';
  readonly methods: readonly PaymentMethod[] = ['CARD'];

  async initiate(input: InitiatePaymentInput, _method: PaymentMethod): Promise<InitiatePaymentResult> {
    const session = await stripeClient().checkout.sessions.create({
      mode: 'payment',
      client_reference_id: input.paymentId,
      customer_email: input.customer.email,
      metadata: { paymentId: input.paymentId, orderNumber: input.orderNumber },
      success_url: `${input.returnUrl}${input.returnUrl.includes('?') ? '&' : '?'}paymentId=${encodeURIComponent(input.paymentId)}`,
      cancel_url: input.returnUrl,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: input.currency.toLowerCase(),
            unit_amount: input.amountMinor,
            product_data: { name: input.description },
          },
        },
      ],
    });
    if (!session.url) {
      throw new AppError(
        'PAYMENT_PROVIDER_REJECTED',
        'Stripe did not return a Checkout Session URL',
        undefined,
        402,
      );
    }
    return { kind: 'redirect', providerRef: session.id, checkoutUrl: session.url, expiresInSeconds: 1_800 };
  }

  async verifyWebhook(req: Request): Promise<WebhookVerification> {
    const signature = req.headers.get('stripe-signature');
    const raw = await req.text(); // 11 §5: one read only
    if (!signature) return { ok: false, providerEventId: '', type: 'signature-missing', payload: raw };
    let event: Stripe.Event;
    try {
      // Signature verification is a pure HMAC check — it needs no API key, so it must not fail
      // just because STRIPE_SECRET_KEY happens to be unset (e.g. a webhook-secret-only deploy).
      event = Stripe.webhooks.constructEvent(raw, signature, webhookSecret());
    } catch (e) {
      logger.warn('stripe webhook signature verification failed', { err: e });
      return { ok: false, providerEventId: '', type: 'signature-invalid', payload: raw };
    }
    return buildWebhookVerification(event);
  }

  async queryStatus(payment: {
    providerRef: string | null;
    providerRequestId: string | null;
    id: string;
  }): Promise<ProviderPaymentStatus> {
    const sessionId = payment.providerRef ?? payment.providerRequestId;
    if (!sessionId) return { status: 'UNKNOWN', raw: { reason: 'no Checkout Session id' } };
    const session = await stripeClient().checkout.sessions.retrieve(sessionId);
    const currency = fromStripeCurrency(session.currency);
    const status: ProviderPaymentStatus['status'] =
      session.status === 'expired' ? 'EXPIRED' : mapCheckoutSessionStatus(session);
    return {
      status,
      amountMinor: status === 'SUCCEEDED' ? (session.amount_total ?? undefined) : undefined,
      currency,
      providerRef: session.id,
      raw: session,
    };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    const session = await stripeClient().checkout.sessions.retrieve(input.providerRef);
    const paymentIntent = paymentIntentId(session);
    if (!paymentIntent) return { status: 'FAILED', message: 'No payment_intent on this Checkout Session' };
    const refund = await stripeClient().refunds.create({
      payment_intent: paymentIntent,
      amount: input.amountMinor,
    });
    return refund.status === 'succeeded' || refund.status === 'pending'
      ? { status: refund.status === 'succeeded' ? 'SUCCEEDED' : 'PENDING', providerRef: refund.id }
      : { status: 'FAILED', message: refund.failure_reason ?? 'Stripe refund rejected' };
  }
}

export const stripeProvider: PaymentProvider = new StripeProvider();
