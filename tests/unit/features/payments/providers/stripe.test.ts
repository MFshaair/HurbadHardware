import { readFileSync } from 'node:fs';
import Stripe from 'stripe';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildWebhookVerification,
  mapCheckoutSessionStatus,
  stripeProvider,
} from '@/features/payments/providers/stripe';

const SECRET = 'whsec_test_secret';
const signingClient = new Stripe('sk_test_dummy');
const fixture = (name: string) => readFileSync(`tests/fixtures/webhooks/${name}.json`, 'utf8');

function post(bodyText: string, secret = SECRET) {
  const header = signingClient.webhooks.generateTestHeaderString({ payload: bodyText, secret });
  return new Request('http://localhost/api/webhooks/stripe', {
    method: 'POST',
    body: bodyText,
    headers: { 'content-type': 'application/json', 'stripe-signature': header },
  });
}

describe('mapCheckoutSessionStatus', () => {
  it('maps paid to SUCCEEDED, expired to CANCELLED, anything else to PENDING', () => {
    expect(mapCheckoutSessionStatus({ payment_status: 'paid', status: 'complete' })).toBe('SUCCEEDED');
    expect(mapCheckoutSessionStatus({ payment_status: 'unpaid', status: 'expired' })).toBe('CANCELLED');
    expect(mapCheckoutSessionStatus({ payment_status: 'unpaid', status: 'open' })).toBe('PENDING');
  });
});

describe('buildWebhookVerification', () => {
  it('reports the completed session amount, currency and our own paymentId from metadata', () => {
    const event = JSON.parse(fixture('stripe-checkout-completed')) as Stripe.Event;
    expect(buildWebhookVerification(event)).toMatchObject({
      ok: true,
      type: 'checkout.session.completed',
      providerEventId: 'evt_test_1',
      paymentId: 'pay_test_1',
      providerRef: 'cs_test_1',
      status: 'SUCCEEDED',
      amountMinor: 129_900,
      currency: 'USD',
      receiptNumber: 'pi_test_1',
    });
  });
  it('maps an expired session to CANCELLED with no amount', () => {
    const event = JSON.parse(fixture('stripe-checkout-expired')) as Stripe.Event;
    expect(buildWebhookVerification(event)).toMatchObject({
      ok: true,
      status: 'CANCELLED',
      amountMinor: undefined,
    });
  });
  it('ignores event types other than checkout.session.completed/expired', () => {
    const event = {
      id: 'evt_x',
      object: 'event',
      type: 'payment_intent.succeeded',
      data: { object: {} },
    } as unknown as Stripe.Event;
    const v = buildWebhookVerification(event);
    expect(v.ok).toBe(false);
    expect(v.type).toBe('payment_intent.succeeded');
  });
  it('gives the duplicate delivery the same providerEventId as the original (Stripe always resends the same event id)', () => {
    const a = buildWebhookVerification(JSON.parse(fixture('stripe-checkout-completed')) as Stripe.Event);
    const b = buildWebhookVerification(JSON.parse(fixture('stripe-duplicate')) as Stripe.Event);
    expect(b.providerEventId).toBe(a.providerEventId);
  });
});

describe('stripeProvider.verifyWebhook', () => {
  beforeEach(() => {
    process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  });

  it('rejects a request with no stripe-signature header', async () => {
    const req = new Request('http://localhost/api/webhooks/stripe', {
      method: 'POST',
      body: fixture('stripe-checkout-completed'),
      headers: { 'content-type': 'application/json' },
    });
    const res = await stripeProvider.verifyWebhook(req);
    expect(res.ok).toBe(false);
    expect(res.type).toBe('signature-missing');
  });

  it('rejects a signature that was not generated with our webhook secret', async () => {
    const res = await stripeProvider.verifyWebhook(
      post(fixture('stripe-checkout-completed'), 'whsec_wrong_secret'),
    );
    expect(res.ok).toBe(false);
    expect(res.type).toBe('signature-invalid');
  });

  it('accepts a correctly signed completed-session event', async () => {
    const res = await stripeProvider.verifyWebhook(post(fixture('stripe-checkout-completed')));
    expect(res).toMatchObject({
      ok: true,
      paymentId: 'pay_test_1',
      status: 'SUCCEEDED',
      amountMinor: 129_900,
      currency: 'USD',
    });
  });

  it('declares STRIPE/CARD', () => {
    expect(stripeProvider.name).toBe('STRIPE');
    expect(stripeProvider.methods).toEqual(['CARD']);
  });
});
