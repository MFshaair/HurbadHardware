import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { resetMemoryKv } from '@/lib/redis';
import { truncateAll } from '../truncate';
import { createOrder, createProduct, createUser, warehouseByCode } from '../../fixtures/factories';
import {
  captureCodPayment,
  pollPaymentStatusService as pollPaymentStatus,
  reconcilePending,
  startPayment,
} from '@/features/payments';
import { fakePaymentProvider, resetFakePaymentProvider } from '../../fakes/fake-payment-provider';

const GUEST = { userId: null, role: null, cartToken: 'tok_guest' };

async function orderWithReservation(fulfilmentType: 'DELIVERY' | 'PICKUP' = 'DELIVERY') {
  const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const order = await createOrder({
    status: 'PENDING_PAYMENT',
    cartToken: 'tok_guest',
    fulfilmentType,
    items: [{ variantId: variant.id, quantity: 1, unitPriceUsdCents: 100_000 }],
  });
  const mgq = await warehouseByCode('MGQ');
  await db.stockReservation.create({
    data: {
      variantId: variant.id,
      warehouseId: mgq.id,
      quantity: 1,
      status: 'ACTIVE',
      orderId: order.id,
      expiresAt: new Date(Date.now() + 900_000),
    },
  });
  return order;
}

describe('pollPaymentStatus', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakePaymentProvider();
    resetMemoryKv();
  });

  it('converges a pushed payment to SUCCEEDED and reports the order status', async () => {
    const order = await orderWithReservation();
    const started = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252611111111',
      locale: 'en',
      access: GUEST,
    });
    const res = await pollPaymentStatus(started.paymentId, GUEST);
    expect(res).toMatchObject({
      status: 'SUCCEEDED',
      orderNumber: order.orderNumber,
      orderStatus: 'CONFIRMED',
    });
  });

  it('converges a scripted failure to FAILED and PAYMENT_FAILED', async () => {
    const order = await orderWithReservation();
    const started = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252612222222',
      locale: 'en',
      access: GUEST,
    });
    const res = await pollPaymentStatus(started.paymentId, GUEST);
    expect(res).toMatchObject({ status: 'FAILED', orderStatus: 'PAYMENT_FAILED' });
  });

  it('does not query the provider twice within the 3 s window', async () => {
    const order = await orderWithReservation();
    const started = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252613333333',
      locale: 'en',
      access: GUEST,
    });
    await pollPaymentStatus(started.paymentId, GUEST);
    fakePaymentProvider.force(started.paymentId, 'SUCCEEDED');
    const second = await pollPaymentStatus(started.paymentId, GUEST);
    expect(second.status).toBe('PENDING'); // short-circuited, provider not asked again
  });

  it('rejects a caller who does not own the order', async () => {
    const order = await orderWithReservation();
    const started = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252613333333',
      locale: 'en',
      access: GUEST,
    });
    await expect(
      pollPaymentStatus(started.paymentId, { userId: null, role: null, cartToken: 'nope' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('reconcilePending', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakePaymentProvider();
    resetMemoryKv();
  });

  it('ignores payments younger than 5 minutes', async () => {
    const order = await orderWithReservation();
    await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252611111111',
      locale: 'en',
      access: GUEST,
    });
    expect(await reconcilePending()).toEqual({ checked: 0, converged: 0 });
  });

  it('converges an older PENDING payment', async () => {
    const order = await orderWithReservation();
    const started = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252611111111',
      locale: 'en',
      access: GUEST,
    });
    await db.payment.update({
      where: { id: started.paymentId },
      data: { createdAt: new Date(Date.now() - 10 * 60_000) },
    });
    expect(await reconcilePending()).toEqual({ checked: 1, converged: 1 });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('CONFIRMED');
  });

  it('expires a payment the provider never resolves once expiresAt has passed', async () => {
    const order = await orderWithReservation();
    const started = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252613333333',
      locale: 'en',
      access: GUEST,
    });
    fakePaymentProvider.force(started.paymentId, 'UNKNOWN');
    await db.payment.update({
      where: { id: started.paymentId },
      data: { createdAt: new Date(Date.now() - 10 * 60_000), expiresAt: new Date(Date.now() - 60_000) },
    });
    const res = await reconcilePending();
    expect(res).toEqual({ checked: 1, converged: 1 });
    expect((await db.payment.findUniqueOrThrow({ where: { id: started.paymentId } })).status).toBe('EXPIRED');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PAYMENT_FAILED');
  });

  it('leaves an unresolved payment PENDING while its window is still open', async () => {
    const order = await orderWithReservation();
    const started = await startPayment({
      orderId: order.id,
      method: 'EVC_PLUS',
      payerPhone: '+252613333333',
      locale: 'en',
      access: GUEST,
    });
    await db.payment.update({
      where: { id: started.paymentId },
      data: { createdAt: new Date(Date.now() - 10 * 60_000), expiresAt: new Date(Date.now() + 600_000) },
    });
    expect(await reconcilePending()).toEqual({ checked: 1, converged: 0 });
    expect((await db.payment.findUniqueOrThrow({ where: { id: started.paymentId } })).status).toBe('PENDING');
  });
});

describe('captureCodPayment', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakePaymentProvider();
    resetMemoryKv();
  });

  it('marks the COD payment SUCCEEDED and stamps paidAt', async () => {
    const staff = await createUser({ role: 'STAFF' });
    const order = await orderWithReservation('PICKUP');
    await startPayment({ orderId: order.id, method: 'COD', locale: 'en', access: GUEST });
    const captured = await captureCodPayment({ orderId: order.id, actorId: staff.id });
    expect(captured.status).toBe('SUCCEEDED');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paidAt).not.toBeNull();
  });

  it('throws PAYMENT_NOT_FOUND when the order has no open COD payment', async () => {
    const staff = await createUser({ role: 'STAFF' });
    const order = await orderWithReservation();
    await expect(captureCodPayment({ orderId: order.id, actorId: staff.id })).rejects.toMatchObject({
      code: 'PAYMENT_NOT_FOUND',
    });
  });
});
