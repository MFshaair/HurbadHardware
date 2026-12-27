import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { truncateAll } from '../truncate';
import { createProduct } from '../../fixtures/factories';
import { getAvailable } from '@/features/inventory';
import {
  commitReservations,
  expireReservations,
  extendReservations,
  releaseReservations,
  reserveForOrder,
} from '@/features/inventory';

async function mgq() {
  return db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });
}
async function fakeOrderRow(warehouseId: string) {
  // minimal order row for FK purposes (createOrder is Task 5)
  return db.order.create({
    data: {
      orderNumber: `HH-000000-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      country: 'SO',
      currency: 'USD',
      exchangeRate: 1,
      subtotalUsdCents: 0,
      totalUsdCents: 0,
      totalMinor: 0,
      contactName: 't',
      contactPhone: '+252611111111',
      fulfilmentType: 'DELIVERY',
      warehouseId,
    },
  });
}

describe('reservations', () => {
  beforeEach(truncateAll);

  it('reserves and reduces available; ACTIVE counts, EXPIRED and COMMITTED do not double count', async () => {
    const w = await mgq();
    const p = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: p.id } });
    const o = await fakeOrderRow(w.id);
    await db.$transaction((tx) =>
      reserveForOrder(tx, {
        orderId: o.id,
        cartId: null,
        warehouseId: w.id,
        lines: [{ variantId: v.id, quantity: 2 }],
        minutes: 15,
      }),
    );
    expect(await getAvailable(v.id, w.id)).toBe(3);
    await db.stockReservation.updateMany({ where: { orderId: o.id }, data: { status: 'EXPIRED' } });
    expect(await getAvailable(v.id, w.id)).toBe(5);
  });

  it('throws STOCK_INSUFFICIENT with per-line detail', async () => {
    const w = await mgq();
    const p = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 1 }] });
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: p.id } });
    const o = await fakeOrderRow(w.id);
    const err = await db
      .$transaction((tx) =>
        reserveForOrder(tx, {
          orderId: o.id,
          cartId: null,
          warehouseId: w.id,
          lines: [{ variantId: v.id, quantity: 3 }],
          minutes: 15,
        }),
      )
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('STOCK_INSUFFICIENT');
    expect((err as AppError).meta?.lines).toEqual([{ variantId: v.id, requested: 3, available: 1 }]);
    expect(await db.stockReservation.count()).toBe(0);
  });

  it('concurrent reservations for the last unit: exactly one succeeds', async () => {
    const w = await mgq();
    const p = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 1 }] });
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: p.id } });
    const [o1, o2] = await Promise.all([fakeOrderRow(w.id), fakeOrderRow(w.id)]);
    const run = (orderId: string) =>
      db.$transaction((tx) =>
        reserveForOrder(tx, {
          orderId,
          cartId: null,
          warehouseId: w.id,
          lines: [{ variantId: v.id, quantity: 1 }],
          minutes: 15,
        }),
      );
    const results = await Promise.allSettled([run(o1.id), run(o2.id)]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect((failed[0]!.reason as AppError).code).toBe('STOCK_INSUFFICIENT');
    expect(await db.stockReservation.count({ where: { status: 'ACTIVE' } })).toBe(1);
  });

  it('commit writes SALE movement and decrements onHand; release restocks committed', async () => {
    const w = await mgq();
    const p = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: p.id } });
    const o = await fakeOrderRow(w.id);
    await db.$transaction((tx) =>
      reserveForOrder(tx, {
        orderId: o.id,
        cartId: null,
        warehouseId: w.id,
        lines: [{ variantId: v.id, quantity: 2 }],
        minutes: 15,
      }),
    );
    await db.$transaction((tx) =>
      commitReservations(tx, { id: o.id, orderNumber: o.orderNumber, warehouseId: w.id }, null),
    );
    const level = await db.inventoryLevel.findUniqueOrThrow({
      where: { variantId_warehouseId: { variantId: v.id, warehouseId: w.id } },
    });
    expect(level.onHand).toBe(3);
    const sale = await db.stockMovement.findFirstOrThrow({ where: { type: 'SALE' } });
    expect(sale.quantity).toBe(-2);
    expect(sale.reference).toBe(o.orderNumber);
    expect(await getAvailable(v.id, w.id)).toBe(3);
    await db.$transaction((tx) =>
      releaseReservations(tx, { id: o.id, orderNumber: o.orderNumber, warehouseId: w.id }, null, true),
    );
    expect(
      (
        await db.inventoryLevel.findUniqueOrThrow({
          where: { variantId_warehouseId: { variantId: v.id, warehouseId: w.id } },
        })
      ).onHand,
    ).toBe(5);
    expect(await db.stockMovement.count({ where: { type: 'RETURN', quantity: 2 } })).toBe(1);
    expect((await db.stockReservation.findFirstOrThrow()).status).toBe('RELEASED');
  });

  it('extend pushes expiresAt forward; expireReservations flips past-due ACTIVE to EXPIRED', async () => {
    const w = await mgq();
    const p = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: p.id } });
    const o = await fakeOrderRow(w.id);
    const now = new Date('2026-09-10T10:00:00Z');
    await db.$transaction((tx) =>
      reserveForOrder(tx, {
        orderId: o.id,
        cartId: null,
        warehouseId: w.id,
        lines: [{ variantId: v.id, quantity: 1 }],
        minutes: 15,
        now,
      }),
    );
    await db.$transaction((tx) => extendReservations(tx, o.id, 15, new Date('2026-09-10T10:10:00Z')));
    const r = await db.stockReservation.findFirstOrThrow();
    expect(r.expiresAt.toISOString()).toBe('2026-09-10T10:25:00.000Z');
    const res = await expireReservations(new Date('2026-09-10T10:26:00Z'));
    expect(res.expired).toBe(1);
    expect((await db.stockReservation.findFirstOrThrow()).status).toBe('EXPIRED');
  });
});
