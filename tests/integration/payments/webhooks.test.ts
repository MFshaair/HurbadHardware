import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createProduct, warehouseByCode } from '../../fixtures/factories';
import { handleWebhook } from '@/features/payments';
import { POST as mpesaPost } from '@/app/api/webhooks/mpesa/route';

const fixture = (n: string) => readFileSync(`tests/fixtures/webhooks/${n}.json`, 'utf8');
const darajaReq = (name: string) =>
  new Request('http://localhost/api/webhooks/mpesa', {
    method: 'POST',
    body: fixture(name),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '196.201.214.200' },
  });

async function kesPaymentAwaitingCallback(amountMinor = 1_290_000) {
  const product = await createProduct({
    variants: [{ priceUsdCents: 100_000, stock: 5, warehouseCode: 'NBO' }],
  });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const order = await createOrder({
    status: 'PENDING_PAYMENT',
    country: 'KE',
    cartToken: 't',
    currency: 'KES',
    totalUsdCents: 100_000,
    totalMinor: amountMinor,
    items: [{ variantId: variant.id, quantity: 1, unitPriceUsdCents: 100_000 }],
  });
  const nbo = await warehouseByCode('NBO');
  await db.stockReservation.create({
    data: {
      variantId: variant.id,
      warehouseId: nbo.id,
      quantity: 1,
      status: 'ACTIVE',
      orderId: order.id,
      expiresAt: new Date(Date.now() + 900_000),
    },
  });
  const payment = await db.payment.create({
    data: {
      orderId: order.id,
      method: 'MPESA',
      provider: 'DARAJA',
      status: 'PENDING',
      amountMinor,
      amountUsdCents: 100_000,
      currency: 'KES',
      providerRef: 'ws_CO_191220191020363925',
      providerRequestId: 'req_1',
      expiresAt: new Date(Date.now() + 120_000),
    },
  });
  return { order, payment };
}

describe('handleWebhook (05 §6, 11 §5)', () => {
  beforeEach(async () => {
    await truncateAll();
    process.env.MPESA_ALLOWED_IPS = '196.201.214.200';
    process.env.PROVIDER_MODE = 'live';
  });

  it('a valid Daraja success confirms the order, stores the receipt and returns 200', async () => {
    const { order, payment } = await kesPaymentAwaitingCallback();
    const res = await handleWebhook('DARAJA', darajaReq('daraja-success'));
    expect(res.status).toBe(200);
    const p = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(p.status).toBe('SUCCEEDED');
    expect(p.receiptNumber).toBe('QGH7XKS9PL');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('CONFIRMED');
    const event = await db.paymentEvent.findFirstOrThrow();
    expect(event).toMatchObject({
      provider: 'DARAJA',
      providerEventId: 'ws_CO_191220191020363925:0',
      paymentId: payment.id,
    });
    expect(event.processedAt).not.toBeNull();
    expect(event.error).toBeNull();
  });

  it('the duplicate fixture is a no-op: one PaymentEvent, one SALE movement, one history row', async () => {
    const { order } = await kesPaymentAwaitingCallback();
    expect((await handleWebhook('DARAJA', darajaReq('daraja-success'))).status).toBe(200);
    expect((await handleWebhook('DARAJA', darajaReq('daraja-duplicate'))).status).toBe(200);
    expect(await db.paymentEvent.count()).toBe(1);
    expect(await db.stockMovement.count({ where: { type: 'SALE' } })).toBe(1);
    expect(await db.orderStatusHistory.count({ where: { orderId: order.id, to: 'CONFIRMED' } })).toBe(1);
  });

  it('the tampered fixture fails the payment with AMOUNT_MISMATCH and never confirms the order', async () => {
    const { order, payment } = await kesPaymentAwaitingCallback();
    const res = await handleWebhook('DARAJA', darajaReq('daraja-tampered'));
    expect(res.status).toBe(200);
    const p = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(p.status).toBe('FAILED');
    expect(p.failureCode).toBe('AMOUNT_MISMATCH');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PAYMENT_FAILED');
  });

  it('the cancelled fixture moves the order to PAYMENT_FAILED', async () => {
    const { order, payment } = await kesPaymentAwaitingCallback();
    await db.payment.update({ where: { id: payment.id }, data: { providerRef: 'ws_CO_191220191020363926' } });
    await handleWebhook('DARAJA', darajaReq('daraja-cancelled'));
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('CANCELLED');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PAYMENT_FAILED');
  });

  it('an unverifiable payload returns 400 and stores nothing', async () => {
    const bad = new Request('http://localhost/api/webhooks/mpesa', {
      method: 'POST',
      body: '{"nope":1}',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '196.201.214.200' },
    });
    expect((await handleWebhook('DARAJA', bad)).status).toBe(400);
    expect(await db.paymentEvent.count()).toBe(0);
  });

  it('a request from a non-allowlisted IP returns 400', async () => {
    const bad = new Request('http://localhost/api/webhooks/mpesa', {
      method: 'POST',
      body: fixture('daraja-success'),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '8.8.8.8' },
    });
    expect((await handleWebhook('DARAJA', bad)).status).toBe(400);
    expect(await db.paymentEvent.count()).toBe(0);
  });

  it('an unknown providerRef still stores the event and returns 200', async () => {
    const res = await handleWebhook('DARAJA', darajaReq('daraja-success'));
    expect(res.status).toBe(200);
    const event = await db.paymentEvent.findFirstOrThrow();
    expect(event.paymentId).toBeNull();
    expect(event.error).toContain('PAYMENT_NOT_FOUND');
  });

  it('the route handler delegates to handleWebhook and returns 200', async () => {
    await kesPaymentAwaitingCallback();
    const res = await mpesaPost(darajaReq('daraja-success'));
    expect(res.status).toBe(200);
    expect(await db.paymentEvent.count()).toBe(1);
  });
});
