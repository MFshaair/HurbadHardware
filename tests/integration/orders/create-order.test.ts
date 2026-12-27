import { beforeEach, describe, expect, it, vi } from 'vitest';

// Next's data cache (used by getRates/getRate) requires a running server; exercise the DB directly.
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { truncateAll } from '../truncate';
import { createCoupon, createProduct, createUser, warehouseByCode } from '../../fixtures/factories';
import { createOrder } from '@/features/orders';
import { ORDER_NUMBER_RE } from '@/features/orders/order-number';

const ADDRESS = {
  fullName: 'Cali Xasan',
  phone: '+252612345678',
  country: 'SO' as const,
  city: 'Mogadishu',
  district: 'Hodan',
  street: null,
  landmark: 'Near Aden Adde',
  directions: null,
};

async function seedCart(
  opts: { qty?: number; stock?: number; price?: number; userId?: string | null; token?: string } = {},
) {
  const product = await createProduct({
    variants: [{ priceUsdCents: opts.price ?? 100_000, stock: opts.stock ?? 5 }],
  });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const cart = await db.cart.create({
    data: {
      token: opts.token ?? `tok_${Math.random().toString(36).slice(2)}`,
      userId: opts.userId ?? null,
      currency: 'USD',
      items: {
        create: [
          { variantId: variant.id, quantity: opts.qty ?? 1, unitPriceUsdCentsSeen: opts.price ?? 100_000 },
        ],
      },
    },
  });
  const zone = await db.deliveryZone.findFirstOrThrow({ where: { country: 'SO', city: 'Mogadishu' } });
  return { product, variant, cart, zone };
}

const baseInput = (cartId: string, cartToken: string, zoneId: string) => ({
  cartId,
  identity: { userId: null, cartToken },
  locale: 'en' as const,
  country: 'SO' as const,
  currency: 'USD' as const,
  paymentMethod: 'EVC_PLUS' as const,
  contact: { name: 'Cali Xasan', phone: '+252612345678', email: null, whatsappOptIn: true },
  fulfilment: { type: 'DELIVERY' as const, zoneId, address: ADDRESS },
  loyaltyPointsToRedeem: 0,
  customerNotes: null,
});

describe('createOrder', () => {
  beforeEach(truncateAll);

  it('creates a PENDING_PAYMENT order with snapshots, reservations, history and a fresh cart on the same token', async () => {
    // Below Mogadishu's 50 000-cent free-shipping threshold, so the zone fee actually applies.
    const { cart, variant, zone, product } = await seedCart({ token: 'tok_guest_1', price: 20_000 });
    const mgq = await warehouseByCode('MGQ');
    const res = await createOrder(baseInput(cart.id, 'tok_guest_1', zone.id));

    expect(res.orderNumber).toMatch(ORDER_NUMBER_RE);
    const order = await db.order.findUniqueOrThrow({
      where: { id: res.orderId },
      include: { items: true, statusHistory: true, reservations: true },
    });
    expect(order.status).toBe('PENDING_PAYMENT');
    expect(order.guestToken).toBe('tok_guest_1');
    expect(order.userId).toBeNull();
    expect(order.warehouseId).toBe(mgq.id);
    expect(order.exchangeRate.toString()).toBe('1');
    expect(order.subtotalUsdCents).toBe(20_000);
    expect(order.shippingUsdCents).toBe(zone.feeUsdCents);
    expect(order.totalUsdCents).toBe(
      order.subtotalUsdCents -
        order.discountUsdCents -
        order.loyaltyDiscountUsdCents +
        order.shippingUsdCents,
    );
    expect(order.totalMinor).toBe(order.totalUsdCents);
    expect(order.whatsappOptIn).toBe(true);
    expect(order.shippingAddress).toMatchObject({ city: 'Mogadishu', landmark: 'Near Aden Adde' });

    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toMatchObject({
      variantId: variant.id,
      productId: product.id,
      sku: variant.sku,
      quantity: 1,
      unitPriceUsdCents: 20_000,
      lineTotalUsdCents: 20_000,
    });
    expect(order.items[0]!.productName.length).toBeGreaterThan(0);

    expect(order.statusHistory).toHaveLength(1);
    expect(order.statusHistory[0]).toMatchObject({ from: null, to: 'PENDING_PAYMENT', actorId: null });

    expect(order.reservations).toHaveLength(1);
    expect(order.reservations[0]).toMatchObject({ variantId: variant.id, quantity: 1, status: 'ACTIVE' });

    const oldCart = await db.cart.findUniqueOrThrow({ where: { id: cart.id } });
    expect(oldCart.status).toBe('CONVERTED');
    expect(oldCart.token).not.toBe('tok_guest_1');
    const newCart = await db.cart.findUniqueOrThrow({
      where: { token: 'tok_guest_1' },
      include: { items: true },
    });
    expect(newCart.status).toBe('ACTIVE');
    expect(newCart.items).toHaveLength(0);
  });

  it('rejects an empty cart with CART_EMPTY and creates nothing', async () => {
    const zone = await db.deliveryZone.findFirstOrThrow({ where: { country: 'SO', city: 'Mogadishu' } });
    const cart = await db.cart.create({ data: { token: 'tok_empty', currency: 'USD' } });
    const err = await createOrder(baseInput(cart.id, 'tok_empty', zone.id)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('CART_EMPTY');
    expect(await db.order.count()).toBe(0);
  });

  it('rejects and rolls back when stock is insufficient', async () => {
    const { cart, zone, variant } = await seedCart({ qty: 3, stock: 1, token: 'tok_low' });
    const err = await createOrder(baseInput(cart.id, 'tok_low', zone.id)).catch((e: unknown) => e);
    expect((err as AppError).code).toBe('STOCK_INSUFFICIENT');
    expect((err as AppError).meta?.lines).toEqual([{ variantId: variant.id, requested: 3, available: 1 }]);
    expect(await db.order.count()).toBe(0);
    expect(await db.stockReservation.count()).toBe(0);
    expect((await db.cart.findUniqueOrThrow({ where: { id: cart.id } })).status).toBe('ACTIVE');
  });

  it('two concurrent orders for the last unit: exactly one succeeds', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 50_000, stock: 1 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    const zone = await db.deliveryZone.findFirstOrThrow({ where: { country: 'SO', city: 'Mogadishu' } });
    const carts = await Promise.all(
      ['tok_a', 'tok_b'].map((token) =>
        db.cart.create({
          data: {
            token,
            currency: 'USD',
            items: { create: [{ variantId: variant.id, quantity: 1, unitPriceUsdCentsSeen: 50_000 }] },
          },
        }),
      ),
    );
    const results = await Promise.allSettled(
      carts.map((c) => createOrder(baseInput(c.id, c.token, zone.id))),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect((rejected[0]!.reason as AppError).code).toBe('STOCK_INSUFFICIENT');
    expect(await db.order.count()).toBe(1);
  });

  it('records the coupon redemption and increments redemptionCount atomically', async () => {
    const { cart, zone } = await seedCart({ token: 'tok_coupon' });
    const coupon = await createCoupon({ code: 'SAVE10', type: 'PERCENT', valueBps: 1000, globalLimit: 1 });
    await db.cart.update({ where: { id: cart.id }, data: { couponId: coupon.id } });
    const res = await createOrder(baseInput(cart.id, 'tok_coupon', zone.id));
    const order = await db.order.findUniqueOrThrow({
      where: { id: res.orderId },
      include: { couponRedemption: true },
    });
    expect(order.discountUsdCents).toBe(10_000);
    expect(order.couponId).toBe(coupon.id);
    expect(order.couponRedemption).toMatchObject({ couponId: coupon.id, discountUsdCents: 10_000 });
    expect((await db.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).redemptionCount).toBe(1);
  });

  it('writes a REDEEM loyalty row capped at balance and 50% of subtotal-after-coupon', async () => {
    const user = await createUser();
    await db.loyaltyTransaction.create({ data: { userId: user.id, type: 'EARN', points: 100_000 } });
    const { cart, zone } = await seedCart({ userId: user.id, token: 'tok_loyalty', price: 10_000 });
    const res = await createOrder({
      ...baseInput(cart.id, 'tok_loyalty', zone.id),
      identity: { userId: user.id, cartToken: 'tok_loyalty' },
      loyaltyPointsToRedeem: 9_000,
    });
    const order = await db.order.findUniqueOrThrow({
      where: { id: res.orderId },
      include: { loyaltyTxs: true },
    });
    expect(order.loyaltyPointsRedeemed).toBe(5_000);
    expect(order.loyaltyDiscountUsdCents).toBe(5_000);
    expect(order.loyaltyTxs).toHaveLength(1);
    expect(order.loyaltyTxs[0]).toMatchObject({ type: 'REDEEM', points: -5_000, orderId: res.orderId });
    expect(order.guestToken).toBeNull();
  });

  it('throws PRICE_CHANGED when a line price moved since it was added', async () => {
    const { cart, zone, variant } = await seedCart({ token: 'tok_price' });
    await db.productVariant.update({ where: { id: variant.id }, data: { priceUsdCents: 120_000 } });
    const err = await createOrder(baseInput(cart.id, 'tok_price', zone.id)).catch((e: unknown) => e);
    expect((err as AppError).code).toBe('PRICE_CHANGED');
    expect(await db.order.count()).toBe(0);
  });

  it('converts the total once at total level for a non-USD charge currency', async () => {
    const { cart, zone } = await seedCart({ token: 'tok_kes', price: 10_000 });
    await db.exchangeRate.upsert({
      where: { currency: 'KES' },
      create: { currency: 'KES', rate: '129', source: 'manual' },
      update: { rate: '129' },
    });
    const res = await createOrder({
      ...baseInput(cart.id, 'tok_kes', zone.id),
      currency: 'KES',
      paymentMethod: 'CARD',
    });
    const order = await db.order.findUniqueOrThrow({ where: { id: res.orderId } });
    expect(order.currency).toBe('KES');
    expect(order.exchangeRate.toString()).toBe('129');
    // 10 300 USD cents = 103 USD × 129 = 13 287 KES = 1 328 700 minor, then ceil to the 1 000-minor step.
    expect(order.totalMinor % 1000).toBe(0);
    expect(order.totalMinor).toBeGreaterThanOrEqual(1_328_700);
  });

  it('PICKUP orders have no shipping fee, no zone and no address snapshot', async () => {
    const { cart } = await seedCart({ token: 'tok_pickup' });
    const mgq = await warehouseByCode('MGQ');
    const res = await createOrder({
      ...baseInput(cart.id, 'tok_pickup', 'unused'),
      fulfilment: { type: 'PICKUP', warehouseId: mgq.id },
    });
    const order = await db.order.findUniqueOrThrow({ where: { id: res.orderId } });
    expect(order.fulfilmentType).toBe('PICKUP');
    expect(order.shippingUsdCents).toBe(0);
    expect(order.deliveryZoneId).toBeNull();
    expect(order.pickupWarehouseId).toBe(mgq.id);
    expect(order.shippingAddress).toBeNull();
  });
});
