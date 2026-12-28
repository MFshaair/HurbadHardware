import { beforeEach, describe, expect, it } from 'vitest';
import type { OrderStatus, Role } from '@prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { truncateAll } from '../truncate';
import {
  createCoupon,
  createOrder,
  createProduct,
  createUser,
  warehouseByCode,
} from '../../fixtures/factories';
import { ORDER_TRANSITIONS, cancelStalePendingOrders, transition } from '@/features/orders';
import { fakeInngestEvents } from '@tests/fakes/fake-inngest';

const SYSTEM = { kind: 'system' } as const;

async function staffActor(): Promise<{ kind: 'staff'; userId: string; role: Role }> {
  const user = await createUser({ role: 'STAFF' });
  return { kind: 'staff', userId: user.id, role: 'STAFF' };
}

async function orderWithStock(qty = 2, status: OrderStatus = 'PENDING_PAYMENT') {
  const product = await createProduct({ variants: [{ priceUsdCents: 50_000, stock: 10 }] });
  const v = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const order = await createOrder({
    status,
    items: [{ variantId: v.id, quantity: qty, unitPriceUsdCents: 50_000 }],
  });
  const mgq = await warehouseByCode('MGQ');
  await db.stockReservation.create({
    data: {
      variantId: v.id,
      warehouseId: mgq.id,
      quantity: qty,
      status: 'ACTIVE',
      orderId: order.id,
      expiresAt: new Date(Date.now() + 900_000),
    },
  });
  return { order, variant: v, warehouse: mgq };
}

describe('transition — guards', () => {
  beforeEach(truncateAll);

  it('rejects every disallowed target with ORDER_INVALID_TRANSITION (table-driven)', async () => {
    const { order } = await orderWithStock(1, 'DELIVERED');
    // DELIVERED itself is excluded: transition() treats a same-status call as idempotent success,
    // not a rejection (covered separately by the "is idempotent" test below).
    const disallowed = (Object.keys(ORDER_TRANSITIONS) as OrderStatus[]).filter(
      (s) => s !== 'DELIVERED' && !ORDER_TRANSITIONS.DELIVERED.includes(s),
    );
    for (const to of disallowed) {
      const err = await transition({ orderId: order.id, to, actor: SYSTEM }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('ORDER_INVALID_TRANSITION');
    }
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('DELIVERED');
  });

  it('maps a FORBIDDEN check to AppError FORBIDDEN and writes no history row', async () => {
    const { order } = await orderWithStock(1, 'CONFIRMED');
    const before = await db.orderStatusHistory.count({ where: { orderId: order.id } });
    const err = await transition({
      orderId: order.id,
      to: 'PROCESSING',
      actor: { kind: 'customer', isOwner: true },
    }).catch((e: unknown) => e);
    expect((err as AppError).code).toBe('FORBIDDEN');
    expect(await db.orderStatusHistory.count({ where: { orderId: order.id } })).toBe(before);
  });

  it('is idempotent when the order is already in the target status', async () => {
    const { order } = await orderWithStock(1, 'CONFIRMED');
    const res = await transition({ orderId: order.id, to: 'CONFIRMED', actor: SYSTEM });
    expect(res.status).toBe('CONFIRMED');
    expect(await db.orderStatusHistory.count({ where: { orderId: order.id, to: 'CONFIRMED' } })).toBe(1);
  });
});

describe('transition — CONFIRMED side effects', () => {
  beforeEach(truncateAll);

  it('commits reservations, writes SALE movements, sets paidAt, bumps salesCount and queues two notifications', async () => {
    const { order, variant, warehouse } = await orderWithStock(2);
    await db.payment.create({
      data: {
        orderId: order.id,
        method: 'EVC_PLUS',
        provider: 'WAAFIPAY',
        status: 'SUCCEEDED',
        amountMinor: order.totalMinor,
        amountUsdCents: order.totalUsdCents,
        currency: 'USD',
        receiptNumber: 'RCPT1',
      },
    });

    await transition({ orderId: order.id, to: 'CONFIRMED', actor: SYSTEM });

    const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.status).toBe('CONFIRMED');
    expect(after.paidAt).not.toBeNull();
    expect((await db.stockReservation.findFirstOrThrow({ where: { orderId: order.id } })).status).toBe(
      'COMMITTED',
    );
    expect(
      (
        await db.inventoryLevel.findUniqueOrThrow({
          where: { variantId_warehouseId: { variantId: variant.id, warehouseId: warehouse.id } },
        })
      ).onHand,
    ).toBe(8);
    expect(
      await db.stockMovement.count({ where: { type: 'SALE', quantity: -2, reference: order.orderNumber } }),
    ).toBe(1);
    expect(
      (await db.product.findFirstOrThrow({ where: { variants: { some: { id: variant.id } } } })).salesCount,
    ).toBe(2);

    const keys = (await db.notificationLog.findMany({ orderBy: { templateKey: 'asc' } })).map((n) => [
      n.templateKey,
      n.dedupeKey,
    ]);
    expect(keys).toEqual([
      ['ORDER_CONFIRMED', `ORDER_CONFIRMED:${order.id}`],
      ['PAYMENT_RECEIVED', `PAYMENT_RECEIVED:${order.id}`],
    ]);

    // orderId must be on the event payload so notify/dispatch can attach the invoice PDF
    // (notifications/service.ts's invoiceAttachment only fires when input.orderId is set).
    const confirmedEvent = fakeInngestEvents().find((e) => e.id === `ORDER_CONFIRMED:${order.id}`);
    expect((confirmedEvent?.data as { orderId?: string } | undefined)?.orderId).toBe(order.id);
  });

  it('COD confirmation leaves paidAt null and queues only ORDER_CONFIRMED', async () => {
    const { order } = await orderWithStock(1);
    await db.payment.create({
      data: {
        orderId: order.id,
        method: 'COD',
        provider: 'INTERNAL',
        status: 'PENDING',
        amountMinor: order.totalMinor,
        amountUsdCents: order.totalUsdCents,
        currency: 'USD',
      },
    });
    await transition({ orderId: order.id, to: 'CONFIRMED', actor: await staffActor() });
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.paidAt).toBeNull();
    expect((await db.notificationLog.findMany()).map((n) => n.templateKey)).toEqual(['ORDER_CONFIRMED']);
  });
});

describe('transition — CANCELLED side effects', () => {
  beforeEach(truncateAll);

  it('releases reservations, restocks committed stock, reverses coupon and loyalty, and creates a refund when paid', async () => {
    const user = await createUser();
    const { order, variant, warehouse } = await orderWithStock(2, 'CONFIRMED');
    const coupon = await createCoupon({ code: 'BACK10', type: 'PERCENT', valueBps: 1000 });
    await db.coupon.update({ where: { id: coupon.id }, data: { redemptionCount: 1 } });
    await db.order.update({
      where: { id: order.id },
      data: { userId: user.id, couponId: coupon.id, loyaltyPointsRedeemed: 300, paidAt: new Date() },
    });
    await db.couponRedemption.create({
      data: { couponId: coupon.id, userId: user.id, orderId: order.id, discountUsdCents: 5_000 },
    });
    await db.loyaltyTransaction.create({
      data: { userId: user.id, type: 'REDEEM', points: -300, orderId: order.id },
    });
    const payment = await db.payment.create({
      data: {
        orderId: order.id,
        method: 'EVC_PLUS',
        provider: 'WAAFIPAY',
        status: 'SUCCEEDED',
        amountMinor: order.totalMinor,
        amountUsdCents: order.totalUsdCents,
        currency: 'USD',
      },
    });
    // stock is already committed for a CONFIRMED order
    await db.stockReservation.updateMany({ where: { orderId: order.id }, data: { status: 'COMMITTED' } });
    await db.inventoryLevel.update({
      where: { variantId_warehouseId: { variantId: variant.id, warehouseId: warehouse.id } },
      data: { onHand: 8 },
    });

    await transition({
      orderId: order.id,
      to: 'CANCELLED',
      actor: await staffActor(),
      reason: 'Customer changed mind',
    });

    const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.status).toBe('CANCELLED');
    expect(after.cancelReason).toBe('Customer changed mind');
    expect(after.cancelledAt).not.toBeNull();
    expect((await db.stockReservation.findFirstOrThrow({ where: { orderId: order.id } })).status).toBe(
      'RELEASED',
    );
    expect(
      (
        await db.inventoryLevel.findUniqueOrThrow({
          where: { variantId_warehouseId: { variantId: variant.id, warehouseId: warehouse.id } },
        })
      ).onHand,
    ).toBe(10);
    expect(await db.couponRedemption.count({ where: { orderId: order.id } })).toBe(0);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).redemptionCount).toBe(0);
    expect(
      await db.loyaltyTransaction.count({ where: { orderId: order.id, type: 'REVERSAL', points: 300 } }),
    ).toBe(1);
    const refund = await db.refund.findFirstOrThrow({ where: { orderId: order.id } });
    expect(refund).toMatchObject({
      paymentId: payment.id,
      status: 'REQUESTED',
      amountUsdCents: order.totalUsdCents,
      restock: true,
    });
    const log = await db.notificationLog.findFirstOrThrow();
    expect(log.templateKey).toBe('ORDER_CANCELLED');
    expect(log.dedupeKey).toBe(`ORDER_CANCELLED:${order.id}`);
  });

  it('does not create a refund when the order was never paid', async () => {
    const { order } = await orderWithStock(1);
    await transition({
      orderId: order.id,
      to: 'CANCELLED',
      actor: { kind: 'customer', isOwner: true },
      reason: 'Changed mind',
    });
    expect(await db.refund.count()).toBe(0);
  });
});

describe('transition — fulfilment side effects', () => {
  beforeEach(truncateAll);

  it('SHIPPED requires a shipment and stamps shippedAt', async () => {
    const { order } = await orderWithStock(1, 'PROCESSING');
    const staff = await staffActor();
    const err = await transition({ orderId: order.id, to: 'SHIPPED', actor: staff }).catch((e: unknown) => e);
    expect((err as AppError).code).toBe('SHIPMENT_REQUIRED');
    await db.shipment.create({ data: { orderId: order.id, carrierName: 'Hurbad Express' } });
    await transition({ orderId: order.id, to: 'SHIPPED', actor: staff });
    expect((await db.shipment.findFirstOrThrow({ where: { orderId: order.id } })).shippedAt).not.toBeNull();
    expect((await db.notificationLog.findMany()).map((n) => n.templateKey)).toEqual(['ORDER_SHIPPED']);
  });

  it('DELIVERED sets deliveredAt, captures a COD payment and queues ORDER_DELIVERED', async () => {
    const { order } = await orderWithStock(1, 'SHIPPED');
    const p = await db.payment.create({
      data: {
        orderId: order.id,
        method: 'COD',
        provider: 'INTERNAL',
        status: 'PENDING',
        amountMinor: order.totalMinor,
        amountUsdCents: order.totalUsdCents,
        currency: 'USD',
      },
    });
    await transition({ orderId: order.id, to: 'DELIVERED', actor: await staffActor() });
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.deliveredAt).not.toBeNull();
    expect(after.paidAt).not.toBeNull();
    expect((await db.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('SUCCEEDED');
    expect((await db.notificationLog.findFirstOrThrow()).dedupeKey).toBe(`ORDER_DELIVERED:${order.id}`);
  });

  it('OUT_FOR_DELIVERY queues ORDER_OUT_FOR_DELIVERY', async () => {
    const { order } = await orderWithStock(1, 'SHIPPED');
    await transition({ orderId: order.id, to: 'OUT_FOR_DELIVERY', actor: await staffActor() });
    expect((await db.notificationLog.findFirstOrThrow()).templateKey).toBe('ORDER_OUT_FOR_DELIVERY');
  });
});

describe('cancelStalePendingOrders', () => {
  beforeEach(truncateAll);

  it('cancels PENDING_PAYMENT orders older than 24 h and leaves younger ones alone', async () => {
    const old = await createOrder({ status: 'PENDING_PAYMENT' });
    const fresh = await createOrder({ status: 'PENDING_PAYMENT' });
    await db.order.update({
      where: { id: old.id },
      data: { createdAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    const res = await cancelStalePendingOrders();
    expect(res.cancelled).toBe(1);
    expect((await db.order.findUniqueOrThrow({ where: { id: old.id } })).status).toBe('CANCELLED');
    expect((await db.order.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe('PENDING_PAYMENT');
  });
});
