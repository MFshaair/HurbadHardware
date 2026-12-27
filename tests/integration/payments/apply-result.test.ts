import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createProduct, warehouseByCode } from '../../fixtures/factories';
import { applyProviderResult } from '@/features/payments';

async function pendingPayment(amountMinor = 100_000) {
  const product = await createProduct({ variants: [{ priceUsdCents: amountMinor, stock: 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const order = await createOrder({
    status: 'PENDING_PAYMENT',
    cartToken: 't',
    items: [{ variantId: variant.id, quantity: 1, unitPriceUsdCents: amountMinor }],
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
  const payment = await db.payment.create({
    data: {
      orderId: order.id,
      method: 'EVC_PLUS',
      provider: 'WAAFIPAY',
      status: 'PENDING',
      amountMinor,
      amountUsdCents: amountMinor,
      currency: 'USD',
    },
  });
  return { order, payment };
}

describe('applyProviderResult', () => {
  beforeEach(truncateAll);

  it('SUCCEEDED sets succeededAt, stores the receipt and confirms the order', async () => {
    const { order, payment } = await pendingPayment();
    await applyProviderResult(
      payment.id,
      {
        status: 'SUCCEEDED',
        amountMinor: 100_000,
        currency: 'USD',
        providerRef: 'PR1',
        receiptNumber: 'QGH7X',
      },
      'webhook',
    );
    const p = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(p.status).toBe('SUCCEEDED');
    expect(p.receiptNumber).toBe('QGH7X');
    expect(p.providerRef).toBe('PR1');
    expect(p.succeededAt).not.toBeNull();
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('CONFIRMED');
  });

  it('is idempotent: a second SUCCEEDED is a no-op and does not duplicate stock movements', async () => {
    const { order, payment } = await pendingPayment();
    await applyProviderResult(
      payment.id,
      { status: 'SUCCEEDED', amountMinor: 100_000, currency: 'USD' },
      'webhook',
    );
    await applyProviderResult(
      payment.id,
      { status: 'SUCCEEDED', amountMinor: 100_000, currency: 'USD' },
      'webhook',
    );
    expect(await db.stockMovement.count({ where: { type: 'SALE' } })).toBe(1);
    expect(await db.orderStatusHistory.count({ where: { orderId: order.id, to: 'CONFIRMED' } })).toBe(1);
  });

  it('amount mismatch fails the payment with AMOUNT_MISMATCH and never confirms the order', async () => {
    const { order, payment } = await pendingPayment();
    await applyProviderResult(
      payment.id,
      { status: 'SUCCEEDED', amountMinor: 1_000, currency: 'USD' },
      'webhook',
    );
    const p = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(p.status).toBe('FAILED');
    expect(p.failureCode).toBe('AMOUNT_MISMATCH');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PAYMENT_FAILED');
  });

  it('currency mismatch is also AMOUNT_MISMATCH', async () => {
    const { payment } = await pendingPayment();
    await applyProviderResult(
      payment.id,
      { status: 'SUCCEEDED', amountMinor: 100_000, currency: 'KES' },
      'webhook',
    );
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).failureCode).toBe(
      'AMOUNT_MISMATCH',
    );
  });

  it('FAILED, CANCELLED and EXPIRED move the order to PAYMENT_FAILED and keep reservations ACTIVE', async () => {
    for (const status of ['FAILED', 'CANCELLED', 'EXPIRED'] as const) {
      await truncateAll();
      const { order, payment } = await pendingPayment();
      await applyProviderResult(
        payment.id,
        { status, failureCode: '1032', failureMessage: 'Cancelled by user' },
        'webhook',
      );
      expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe(status);
      expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PAYMENT_FAILED');
      expect((await db.stockReservation.findFirstOrThrow({ where: { orderId: order.id } })).status).toBe(
        'ACTIVE',
      );
    }
  });

  it('PENDING only records the providerRef', async () => {
    const { order, payment } = await pendingPayment();
    await applyProviderResult(payment.id, { status: 'PENDING', providerRef: 'PR9' }, 'query');
    expect(await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).toMatchObject({
      status: 'PENDING',
      providerRef: 'PR9',
    });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PENDING_PAYMENT');
  });

  it('does nothing when the payment is already terminal', async () => {
    const { payment } = await pendingPayment();
    await db.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
    await applyProviderResult(
      payment.id,
      { status: 'SUCCEEDED', amountMinor: 100_000, currency: 'USD' },
      'webhook',
    );
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('FAILED');
  });
});
