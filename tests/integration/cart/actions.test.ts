import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => undefined }));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: () => undefined, get: () => undefined }) }));

const CTX = {
  userId: null,
  role: null,
  amr: [] as string[],
  locale: 'en' as const,
  currency: 'USD' as const,
  country: 'SO' as const,
  cartToken: 'tok-actions-0000000000000000000',
  ip: '127.0.0.1',
  requestId: 'req-1',
};

vi.mock('@/lib/action-context', () => ({ resolveRequestContext: async () => CTX }));

import { db } from '@/lib/db';
import { createProduct, createCoupon } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

const {
  addToCart,
  applyCoupon,
  captureCartContact,
  removeCartLine,
  removeCoupon,
  setCartCurrency,
  updateCartLine,
} = await import('@/features/cart/actions');

async function variantOf(productId: string) {
  return db.productVariant.findFirstOrThrow({ where: { productId } });
}

describe('cart actions', () => {
  beforeEach(truncateAll);

  it('addToCart returns the CartDTO and rejects bad input with VALIDATION_ERROR', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
    const variant = await variantOf(product.id);
    const ok = await addToCart({ variantId: variant.id, quantity: 2 });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.itemCount).toBe(2);
      expect(ok.data.totals.total).toEqual({ amount: 200_000, currency: 'USD' });
    }

    const bad = await addToCart({ variantId: variant.id, quantity: 0 });
    expect(bad).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });

    const tooMany = await addToCart({ variantId: variant.id, quantity: 51 });
    expect(tooMany).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
  });

  it('addToCart maps a domain AppError to an error result, not an exception', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 1 }] });
    const variant = await variantOf(product.id);
    const res = await addToCart({ variantId: variant.id, quantity: 2 });
    expect(res).toMatchObject({ ok: false, error: { code: 'STOCK_INSUFFICIENT' } });
  });

  it('updateCartLine with quantity 0 removes the line', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addToCart({ variantId: variant.id, quantity: 1 });
    const line = await db.cartItem.findFirstOrThrow();
    const res = await updateCartLine({ lineId: line.id, quantity: 0 });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.lines).toHaveLength(0);
  });

  it('removeCartLine removes and returns the updated cart', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addToCart({ variantId: variant.id, quantity: 1 });
    const line = await db.cartItem.findFirstOrThrow();
    const res = await removeCartLine({ lineId: line.id });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.itemCount).toBe(0);
  });

  it('applyCoupon then removeCoupon round-trips through the DTO totals', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addToCart({ variantId: variant.id, quantity: 1 });
    await createCoupon({ code: 'TEN', type: 'PERCENT', valueBps: 1000 });

    const applied = await applyCoupon({ code: 'ten' });
    expect(applied.ok).toBe(true);
    if (applied.ok) {
      expect(applied.data.totals.couponCode).toBe('TEN');
      expect(applied.data.totals.total.amount).toBe(90_000);
    }

    const removed = await removeCoupon({});
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.data.totals.couponCode).toBeNull();
      expect(removed.data.totals.total.amount).toBe(100_000);
    }
  });

  it('applyCoupon surfaces the specific coupon error code', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addToCart({ variantId: variant.id, quantity: 1 });
    await createCoupon({ code: 'BIG', type: 'PERCENT', valueBps: 1000, minSubtotalUsdCents: 500_000 });
    expect(await applyCoupon({ code: 'BIG' })).toMatchObject({
      ok: false,
      error: { code: 'COUPON_MIN_SUBTOTAL' },
    });
  });

  it('setCartCurrency persists the cart currency and returns totals in it', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 129_900, stock: 5 }] });
    const variant = await variantOf(product.id);
    await addToCart({ variantId: variant.id, quantity: 1 });
    const res = await setCartCurrency({ currency: 'KES' });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.totals.currency).toBe('KES');
      expect(res.data.totals.total.amount).toBe(16_758_000);
    }
    expect((await db.cart.findFirstOrThrow()).currency).toBe('KES');
    expect(await setCartCurrency({ currency: 'XXX' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('setCartCurrency also persists User.currency for a signed-in shopper', async () => {
    // Re-import the actions module with a user-bound context.
    vi.resetModules();
    const user = await db.user.create({ data: { phone: '+252612000001', currency: 'USD', country: 'SO' } });
    vi.doMock('@/lib/action-context', () => ({
      resolveRequestContext: async () => ({ ...CTX, userId: user.id }),
    }));
    const { setCartCurrency: setCurrencyAsUser } = await import('@/features/cart/actions');

    const res = await setCurrencyAsUser({ currency: 'KES' });
    expect(res.ok).toBe(true);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).currency).toBe('KES');
    vi.doUnmock('@/lib/action-context');
  });

  it('captureCartContact stores contact details and requires at least one field', async () => {
    const res = await captureCartContact({ phone: '+252612345678' });
    expect(res).toEqual({ ok: true, data: null });
    expect((await db.cart.findFirstOrThrow()).contactPhone).toBe('+252612345678');
    expect(await captureCartContact({})).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(await captureCartContact({ email: 'not-an-email' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
  });
});
