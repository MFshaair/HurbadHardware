import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { truncateAll } from '../truncate';
import { createOrder, createProduct, warehouseByCode } from '../../fixtures/factories';
import { startPayment } from '@/features/payments';
import { resetFakePaymentProvider } from '../../fakes/fake-payment-provider';

const GUEST = { userId: null, role: null, cartToken: 'tok_guest' };

async function pendingOrder(overrides: Partial<Parameters<typeof createOrder>[0]> = {}) {
  const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const order = await createOrder({
    status: 'PENDING_PAYMENT',
    cartToken: 'tok_guest',
    items: [{ variantId: variant.id, quantity: 1, unitPriceUsdCents: 100_000 }],
    ...overrides,
  });
  const mgq = await warehouseByCode('MGQ');
  await db.stockReservation.create({
    data: {
      variantId: variant.id,
      warehouseId: mgq.id,
      quantity: 1,
      status: 'ACTIVE',
      orderId: order.id,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  return order;
}

describe('startPayment', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakePaymentProvider();
  });

  it('push method: creates a PENDING payment, stores providerRef and expiresAt, extends reservations', async () => {
    const order = await pendingOrder();
    const before = await db.stockReservation.findFirstOrThrow({ where: { orderId: order.id } });
    const res = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252611111111',
      locale: 'en',
      access: GUEST,
    });
    expect(res).toMatchObject({ kind: 'push', orderNumber: order.orderNumber });
    expect(res.expiresAt).toBeTruthy();
    const p = await db.payment.findUniqueOrThrow({ where: { id: res.paymentId } });
    expect(p).toMatchObject({
      status: 'PENDING',
      method: 'EVC_PLUS',
      provider: 'WAAFIPAY',
      amountMinor: order.totalMinor,
      amountUsdCents: order.totalUsdCents,
      currency: 'USD',
      payerPhone: '+252611111111',
    });
    expect(p.providerRef).toBe(`fake_${p.id}`);
    expect(p.providerRequestId).toBe(p.id);
    const after = await db.stockReservation.findFirstOrThrow({ where: { orderId: order.id } });
    expect(after.expiresAt.getTime()).toBeGreaterThan(before.expiresAt.getTime());
  });

  it('immediate SUCCEEDED (phone ending 0000) confirms the order in the same call', async () => {
    const order = await pendingOrder();
    const res = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252610000000',
      locale: 'en',
      access: GUEST,
    });
    expect(res.kind).toBe('immediate');
    expect(res.status).toBe('SUCCEEDED');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('CONFIRMED');
  });

  it('COD returns immediate PENDING and confirms the order without paidAt', async () => {
    const order = await pendingOrder({ fulfilmentType: 'PICKUP' });
    const res = await startPayment({ orderId: order.id, method: 'COD', locale: 'en', access: GUEST });
    expect(res).toMatchObject({ kind: 'immediate', status: 'PENDING' });
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.status).toBe('CONFIRMED');
    expect(after.paidAt).toBeNull();
    expect((await db.payment.findFirstOrThrow({ where: { orderId: order.id } })).status).toBe('PENDING');
  });

  it('redirect method stores the checkout URL', async () => {
    const order = await pendingOrder();
    const res = await startPayment({ orderId: order.id, method: 'CARD', locale: 'en', access: GUEST });
    expect(res.kind).toBe('redirect');
    expect(res.checkoutUrl).toContain('/__fake/checkout?paymentId=');
    expect((await db.payment.findUniqueOrThrow({ where: { id: res.paymentId } })).checkoutUrl).toBe(
      res.checkoutUrl,
    );
  });

  it('rejects a second open payment with PAYMENT_OPEN_EXISTS', async () => {
    const order = await pendingOrder();
    await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252613333333',
      locale: 'en',
      access: GUEST,
    });
    const err = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252613333333',
      locale: 'en',
      access: GUEST,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('PAYMENT_OPEN_EXISTS');
  });

  it('expires a stale open payment and lets a new one start', async () => {
    const order = await pendingOrder();
    const first = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252613333333',
      locale: 'en',
      access: GUEST,
    });
    await db.payment.update({
      where: { id: first.paymentId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const second = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252613333333',
      locale: 'en',
      access: GUEST,
    });
    expect(second.paymentId).not.toBe(first.paymentId);
    expect((await db.payment.findUniqueOrThrow({ where: { id: first.paymentId } })).status).toBe('EXPIRED');
  });

  it('rejects an unavailable method, a bad payer phone and a wrong guest token', async () => {
    const order = await pendingOrder();
    await expect(
      startPayment({
        orderId: order.id,
        method: 'MPESA',
        payerPhone: '+254712345678',
        locale: 'en',
        access: GUEST,
      }),
    ).rejects.toMatchObject({
      code: 'PAYMENT_METHOD_UNAVAILABLE',
    });
    await expect(
      startPayment({
        orderId: order.id,
        method: 'EVC_PLUS',
        payerPhone: '+252652345678',
        locale: 'en',
        access: GUEST,
      }),
    ).rejects.toMatchObject({
      code: 'PAYMENT_PHONE_INVALID_FOR_METHOD',
    });
    await expect(
      startPayment({
        orderId: order.id,
        method: 'EVC_PLUS',
        payerPhone: '+252611111111',
        locale: 'en',
        access: { userId: null, role: null, cartToken: 'tok_other' },
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuses to start a payment on an order that is not payable', async () => {
    const order = await pendingOrder({ status: 'DELIVERED' });
    await expect(
      startPayment({
        orderId: order.id,
        method: 'EVC_PLUS',
        payerPhone: '+252611111111',
        locale: 'en',
        access: GUEST,
      }),
    ).rejects.toMatchObject({
      code: 'ORDER_INVALID_TRANSITION',
    });
  });

  it('re-reserves expired reservations on retry and surfaces STOCK_INSUFFICIENT when the stock has gone', async () => {
    const order = await pendingOrder();
    const reservation = await db.stockReservation.findFirstOrThrow({ where: { orderId: order.id } });
    await db.stockReservation.update({ where: { id: reservation.id }, data: { status: 'EXPIRED' } });
    await db.inventoryLevel.update({
      where: {
        variantId_warehouseId: { variantId: reservation.variantId, warehouseId: reservation.warehouseId },
      },
      data: { onHand: 0 },
    });
    await expect(
      startPayment({
        orderId: order.id,
        method: 'EVC_PLUS',
        payerPhone: '+252611111111',
        locale: 'en',
        access: GUEST,
      }),
    ).rejects.toMatchObject({
      code: 'STOCK_INSUFFICIENT',
    });
  });
});
