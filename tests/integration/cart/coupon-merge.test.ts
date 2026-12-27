import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => undefined }));

import { db } from '@/lib/db';
import {
  addLine,
  applyCouponToCart,
  captureContact,
  getOrCreateCart,
  removeCouponFromCart,
  setCurrency,
} from '@/features/cart/service';
import { mergeGuestCartIntoUser } from '@/features/cart/merge';
import { createCoupon, createProduct, createUser } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

const GUEST = { userId: null, cartToken: 'tok-cm-guest-00000000000000000' };

async function variantOf(productId: string) {
  return db.productVariant.findFirstOrThrow({ where: { productId } });
}

describe('cart coupon, currency and contact', () => {
  beforeEach(truncateAll);

  it('applies a valid coupon by code, case-insensitively', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const coupon = await createCoupon({ code: 'SAVE10', type: 'PERCENT', valueBps: 1000 });
    const cart = await applyCouponToCart(GUEST, { code: 'save10' });
    expect(cart.couponId).toBe(coupon.id);
  });

  it('refuses a coupon on an empty cart with CART_EMPTY', async () => {
    await createCoupon({ code: 'SAVE10', type: 'PERCENT', valueBps: 1000 });
    await getOrCreateCart(GUEST);
    await expect(applyCouponToCart(GUEST, { code: 'SAVE10' })).rejects.toMatchObject({ code: 'CART_EMPTY' });
  });

  it('propagates the specific coupon error and leaves the cart untouched', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    await createCoupon({ code: 'BIGSPEND', type: 'PERCENT', valueBps: 1000, minSubtotalUsdCents: 500_000 });
    await expect(applyCouponToCart(GUEST, { code: 'BIGSPEND' })).rejects.toMatchObject({
      code: 'COUPON_MIN_SUBTOTAL',
    });
    expect((await db.cart.findFirstOrThrow()).couponId).toBeNull();

    await expect(applyCouponToCart(GUEST, { code: 'NOPE' })).rejects.toMatchObject({
      code: 'COUPON_NOT_FOUND',
    });
  });

  it('requires sign-in for a first-order-only coupon', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    await createCoupon({
      code: 'WELCOME10',
      type: 'PERCENT',
      valueBps: 1000,
      firstOrderOnly: true,
      perUserLimit: 1,
    });
    await expect(applyCouponToCart(GUEST, { code: 'WELCOME10' })).rejects.toMatchObject({
      code: 'COUPON_REQUIRES_LOGIN',
    });
  });

  it('replaces a previously applied coupon (coupons are not stackable)', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    await createCoupon({ code: 'A10', type: 'PERCENT', valueBps: 1000 });
    const b = await createCoupon({ code: 'B20', type: 'PERCENT', valueBps: 2000 });
    await applyCouponToCart(GUEST, { code: 'A10' });
    const cart = await applyCouponToCart(GUEST, { code: 'B20' });
    expect(cart.couponId).toBe(b.id);
  });

  it('removeCouponFromCart clears the coupon and is idempotent', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    await createCoupon({ code: 'X10', type: 'PERCENT', valueBps: 1000 });
    await applyCouponToCart(GUEST, { code: 'X10' });
    expect((await removeCouponFromCart(GUEST)).couponId).toBeNull();
    expect((await removeCouponFromCart(GUEST)).couponId).toBeNull();
  });

  it('setCurrency persists on the cart and creates one if needed', async () => {
    const cart = await setCurrency(GUEST, 'KES');
    expect(cart.currency).toBe('KES');
    expect((await setCurrency(GUEST, 'ETB')).id).toBe(cart.id);
  });

  it('captureContact stores normalised phone and email and bumps lastActivityAt', async () => {
    const cart = await getOrCreateCart(GUEST);
    await db.cart.update({
      where: { id: cart.id },
      data: { lastActivityAt: new Date('2020-01-01T00:00:00Z') },
    });
    await captureContact(GUEST, { phone: '+252612345678', email: '  Buyer@Example.COM ' });
    const after = await db.cart.findUniqueOrThrow({ where: { id: cart.id } });
    expect(after.contactPhone).toBe('+252612345678');
    expect(after.contactEmail).toBe('buyer@example.com');
    expect(after.lastActivityAt.getUTCFullYear()).toBeGreaterThan(2020);
  });

  it('captureContact leaves an existing value alone when the new one is absent', async () => {
    await captureContact(GUEST, { phone: '+252612345678' });
    await captureContact(GUEST, { email: 'buyer@example.com' });
    const after = await db.cart.findFirstOrThrow();
    expect(after.contactPhone).toBe('+252612345678');
    expect(after.contactEmail).toBe('buyer@example.com');
  });
});

describe('mergeGuestCartIntoUser', () => {
  beforeEach(truncateAll);

  it('moves a guest cart to a user who has no cart yet', async () => {
    const user = await createUser({ country: 'SO' });
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addLine(GUEST, { variantId: variant.id, quantity: 2, country: 'SO' });

    await mergeGuestCartIntoUser(GUEST.cartToken, user.id);

    const carts = await db.cart.findMany();
    expect(carts).toHaveLength(1);
    expect(carts[0]!.userId).toBe(user.id);
    expect(carts[0]!.status).toBe('ACTIVE');
    expect(await db.cartItem.count({ where: { cartId: carts[0]!.id } })).toBe(1);
  });

  it('sums quantities into the user cart and caps at available stock', async () => {
    const user = await createUser({ country: 'SO' });
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 4 }] });
    const variant = await variantOf(product.id);
    await addLine(
      { userId: user.id, cartToken: 'tok-user-000000000000000000000' },
      { variantId: variant.id, quantity: 3, country: 'SO' },
    );
    await addLine(GUEST, { variantId: variant.id, quantity: 3, country: 'SO' });

    await mergeGuestCartIntoUser(GUEST.cartToken, user.id);

    const userCart = await db.cart.findFirstOrThrow({ where: { userId: user.id, status: 'ACTIVE' } });
    const items = await db.cartItem.findMany({ where: { cartId: userCart.id } });
    expect(items).toHaveLength(1);
    expect(items[0]!.quantity).toBe(4); // 3 + 3 capped at onHand 4
    const guestCart = await db.cart.findFirstOrThrow({ where: { token: GUEST.cartToken } });
    expect(guestCart.status).toBe('MERGED');
  });

  it('brings across guest-only variants', async () => {
    const user = await createUser({ country: 'SO' });
    const product = await createProduct({
      variants: [
        { priceUsdCents: 1000, stock: 5 },
        { priceUsdCents: 2000, stock: 5 },
      ],
    });
    const variants = await db.productVariant.findMany({
      where: { productId: product.id },
      orderBy: { position: 'asc' },
    });
    await addLine(
      { userId: user.id, cartToken: 'tok-user-000000000000000000000' },
      { variantId: variants[0]!.id, quantity: 1, country: 'SO' },
    );
    await addLine(GUEST, { variantId: variants[1]!.id, quantity: 2, country: 'SO' });

    await mergeGuestCartIntoUser(GUEST.cartToken, user.id);

    const userCart = await db.cart.findFirstOrThrow({ where: { userId: user.id, status: 'ACTIVE' } });
    expect(await db.cartItem.count({ where: { cartId: userCart.id } })).toBe(2);
  });

  it('carries the guest coupon over only when the user cart has none', async () => {
    const user = await createUser({ country: 'SO' });
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
    const variant = await variantOf(product.id);
    const guestCoupon = await createCoupon({ code: 'GUESTC', type: 'PERCENT', valueBps: 1000 });
    await addLine(
      { userId: user.id, cartToken: 'tok-user-000000000000000000000' },
      { variantId: variant.id, quantity: 1, country: 'SO' },
    );
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    await applyCouponToCart(GUEST, { code: 'GUESTC' });

    await mergeGuestCartIntoUser(GUEST.cartToken, user.id);

    const userCart = await db.cart.findFirstOrThrow({ where: { userId: user.id, status: 'ACTIVE' } });
    expect(userCart.couponId).toBe(guestCoupon.id);
  });

  it('drops lines whose stock has gone to zero', async () => {
    const user = await createUser({ country: 'SO' });
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 2 }] });
    const variant = await variantOf(product.id);
    await addLine(GUEST, { variantId: variant.id, quantity: 2, country: 'SO' });
    const mgq = await db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });
    await db.inventoryLevel.update({
      where: { variantId_warehouseId: { variantId: variant.id, warehouseId: mgq.id } },
      data: { onHand: 0 },
    });

    await mergeGuestCartIntoUser(GUEST.cartToken, user.id);

    const userCart = await db.cart.findFirstOrThrow({ where: { userId: user.id, status: 'ACTIVE' } });
    expect(await db.cartItem.count({ where: { cartId: userCart.id } })).toBe(0);
  });

  it('is a no-op for an unknown or empty guest token', async () => {
    const user = await createUser({ country: 'SO' });
    await expect(mergeGuestCartIntoUser('tok-nothing-000000000000000000', user.id)).resolves.toBeUndefined();
    await expect(mergeGuestCartIntoUser('', user.id)).resolves.toBeUndefined();
    expect(await db.cart.count()).toBe(0);
  });

  it('is idempotent — running twice does not double quantities', async () => {
    const user = await createUser({ country: 'SO' });
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 10 }] });
    const variant = await variantOf(product.id);
    await addLine(GUEST, { variantId: variant.id, quantity: 2, country: 'SO' });
    await mergeGuestCartIntoUser(GUEST.cartToken, user.id);
    await mergeGuestCartIntoUser(GUEST.cartToken, user.id);
    const userCart = await db.cart.findFirstOrThrow({ where: { userId: user.id, status: 'ACTIVE' } });
    const items = await db.cartItem.findMany({ where: { cartId: userCart.id } });
    expect(items[0]!.quantity).toBe(2);
  });
});
