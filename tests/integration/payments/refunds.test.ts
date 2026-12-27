import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createProduct, createUser, warehouseByCode } from '../../fixtures/factories';
import { requestRefund, markRefundManual } from '@/features/payments';
import { resetFakePaymentProvider } from '../../fakes/fake-payment-provider';
import type { CurrencyCode, OrderStatus } from '@prisma/client';

async function paidOrder(
  opts: {
    currency?: CurrencyCode;
    rate?: string;
    totalUsdCents?: number;
    totalMinor?: number;
    status?: Extract<OrderStatus, 'CONFIRMED' | 'SHIPPED'>;
  } = {},
) {
  const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const order = await createOrder({
    status: opts.status ?? 'CONFIRMED',
    cartToken: 't',
    currency: opts.currency ?? 'USD',
    totalUsdCents: opts.totalUsdCents ?? 100_000,
    totalMinor: opts.totalMinor ?? 100_000,
    items: [{ variantId: variant.id, quantity: 1, unitPriceUsdCents: 100_000 }],
  });
  if (opts.rate) await db.order.update({ where: { id: order.id }, data: { exchangeRate: opts.rate } });
  const mgq = await warehouseByCode('MGQ');
  await db.stockReservation.create({
    data: {
      variantId: variant.id,
      warehouseId: mgq.id,
      quantity: 1,
      status: 'COMMITTED',
      orderId: order.id,
      expiresAt: new Date(Date.now() + 900_000),
    },
  });
  await db.inventoryLevel.update({
    where: { variantId_warehouseId: { variantId: variant.id, warehouseId: mgq.id } },
    data: { onHand: 4 },
  });
  const payment = await db.payment.create({
    data: {
      orderId: order.id,
      method: 'EVC_PLUS',
      provider: 'WAAFIPAY',
      status: 'SUCCEEDED',
      succeededAt: new Date(),
      amountMinor: opts.totalMinor ?? 100_000,
      amountUsdCents: opts.totalUsdCents ?? 100_000,
      currency: opts.currency ?? 'USD',
      providerRef: 'TX1',
    },
  });
  return { order, payment, variantId: variant.id, warehouseId: mgq.id };
}

describe('requestRefund', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakePaymentProvider();
  });

  it('full refund succeeds, marks the payment REFUNDED, the order REFUNDED and restocks', async () => {
    const manager = await createUser({ role: 'MANAGER' });
    const { order, payment, variantId, warehouseId } = await paidOrder();
    const refund = await requestRefund({
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: 100_000,
      reason: 'Damaged on arrival',
      restock: true,
      actorId: manager.id,
    });
    expect(refund).toMatchObject({
      status: 'SUCCEEDED',
      amountUsdCents: 100_000,
      amountMinor: 100_000,
      currency: 'USD',
      restock: true,
    });
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('REFUNDED');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('REFUNDED');
    expect(
      (
        await db.inventoryLevel.findUniqueOrThrow({
          where: { variantId_warehouseId: { variantId, warehouseId } },
        })
      ).onHand,
    ).toBe(5);
    expect((await db.notificationLog.findFirstOrThrow()).templateKey).toBe('REFUND_ISSUED');
  });

  it('partial refund leaves the payment PARTIALLY_REFUNDED and the order untouched', async () => {
    const manager = await createUser({ role: 'MANAGER' });
    const { order, payment } = await paidOrder();
    const refund = await requestRefund({
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: 30_000,
      reason: 'Partial goodwill',
      restock: false,
      actorId: manager.id,
    });
    expect(refund.status).toBe('SUCCEEDED');
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe(
      'PARTIALLY_REFUNDED',
    );
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('CONFIRMED');
  });

  it('converts with the order exchange rate, not a live rate', async () => {
    const manager = await createUser({ role: 'MANAGER' });
    const { order, payment } = await paidOrder({
      currency: 'KES',
      rate: '129',
      totalUsdCents: 100_000,
      totalMinor: 12_900_000,
    });
    // `ExchangeRate` is seed/reference data that `truncateAll()` deliberately keeps (see
    // `tests/integration/truncate.ts`), so it is not reset between tests. Restore the seeded
    // KES rate (129, source 'seed') afterwards so later test files that rely on it (e.g.
    // `tests/integration/cart/actions.test.ts`) aren't affected by this file's mutation —
    // integration tests all share one process (`singleFork: true`).
    try {
      await db.exchangeRate.upsert({
        where: { currency: 'KES' },
        create: { currency: 'KES', rate: '200', source: 'manual' },
        update: { rate: '200', source: 'manual' },
      });
      const refund = await requestRefund({
        orderId: order.id,
        paymentId: payment.id,
        amountUsdCents: 50_000,
        reason: 'Half',
        restock: false,
        actorId: manager.id,
      });
      expect(refund.amountMinor).toBe(6_450_000); // 500 USD × 129 × 100
      expect(refund.currency).toBe('KES');
    } finally {
      await db.exchangeRate.upsert({
        where: { currency: 'KES' },
        create: { currency: 'KES', rate: '129', source: 'seed', isOverridden: false },
        update: { rate: '129', source: 'seed', isOverridden: false },
      });
    }
  });

  it('rejects an amount exceeding what is left with REFUND_EXCEEDS_PAID', async () => {
    const manager = await createUser({ role: 'MANAGER' });
    const { order, payment } = await paidOrder();
    await requestRefund({
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: 80_000,
      reason: 'First',
      restock: false,
      actorId: manager.id,
    });
    await expect(
      requestRefund({
        orderId: order.id,
        paymentId: payment.id,
        amountUsdCents: 30_000,
        reason: 'Second',
        restock: false,
        actorId: manager.id,
      }),
    ).rejects.toMatchObject({ code: 'REFUND_EXCEEDS_PAID' });
  });

  it('rejects a refund against a payment that never succeeded', async () => {
    const manager = await createUser({ role: 'MANAGER' });
    const { order, payment } = await paidOrder();
    await db.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
    await expect(
      requestRefund({
        orderId: order.id,
        paymentId: payment.id,
        amountUsdCents: 1_000,
        reason: 'x',
        restock: false,
        actorId: manager.id,
      }),
    ).rejects.toMatchObject({ code: 'REFUND_UNSUPPORTED' });
  });

  it('an UNSUPPORTED provider refund becomes MANUAL and does not change the payment status', async () => {
    const manager = await createUser({ role: 'MANAGER' });
    const { order, payment } = await paidOrder();
    const refund = await requestRefund({
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: 100_000,
      reason: 'UNSUPPORTED route test',
      restock: false,
      actorId: manager.id,
    });
    expect(refund.status).toBe('MANUAL');
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('SUCCEEDED');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('CONFIRMED');
  });

  it('does not restock a shipped order', async () => {
    const manager = await createUser({ role: 'MANAGER' });
    const { order, payment, variantId, warehouseId } = await paidOrder({ status: 'SHIPPED' });
    await requestRefund({
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: 100_000,
      reason: 'Lost in transit',
      restock: true,
      actorId: manager.id,
    });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('REFUNDED');
    expect(
      (
        await db.inventoryLevel.findUniqueOrThrow({
          where: { variantId_warehouseId: { variantId, warehouseId } },
        })
      ).onHand,
    ).toBe(4);
  });
});

describe('markRefundManual', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakePaymentProvider();
  });

  it('records the manual reference, completes the refund and updates the payment', async () => {
    const manager = await createUser({ role: 'MANAGER' });
    const { order, payment } = await paidOrder();
    const refund = await requestRefund({
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: 100_000,
      reason: 'UNSUPPORTED route test',
      restock: false,
      actorId: manager.id,
    });
    const done = await markRefundManual({
      refundId: refund.id,
      manualReference: 'CASH-2026-0910-01',
      actorId: manager.id,
    });
    expect(done).toMatchObject({ status: 'SUCCEEDED', manualReference: 'CASH-2026-0910-01' });
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('REFUNDED');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('REFUNDED');
  });

  it('refuses to mark a refund that is not MANUAL', async () => {
    const manager = await createUser({ role: 'MANAGER' });
    const { order, payment } = await paidOrder();
    const refund = await requestRefund({
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: 10_000,
      reason: 'Goodwill',
      restock: false,
      actorId: manager.id,
    });
    await expect(
      markRefundManual({ refundId: refund.id, manualReference: 'X', actorId: manager.id }),
    ).rejects.toMatchObject({ code: 'REFUND_UNSUPPORTED' });
  });
});
