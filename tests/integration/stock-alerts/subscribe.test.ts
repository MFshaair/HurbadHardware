import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { subscribeStockAlert } from '@/features/stock-alerts/service';
import { createProduct, createUser } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

async function variantOf(productId: string) {
  return db.productVariant.findFirstOrThrow({ where: { productId } });
}

describe('subscribeStockAlert', () => {
  beforeEach(truncateAll);

  it('creates an alert for a guest phone and normalises the value', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 0 }] });
    const variant = await variantOf(product.id);
    expect(
      await subscribeStockAlert({
        variantId: variant.id,
        userId: null,
        phone: ' +252612345678 ',
        locale: 'so',
      }),
    ).toEqual({ created: true });
    const row = await db.stockAlert.findFirstOrThrow();
    expect(row.phone).toBe('+252612345678');
    expect(row.locale).toBe('so');
    expect(row.notifiedAt).toBeNull();
  });

  it('creates an alert for a guest email lower-cased', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 0 }] });
    const variant = await variantOf(product.id);
    await subscribeStockAlert({
      variantId: variant.id,
      userId: null,
      email: '  Buyer@Example.COM ',
      locale: 'en',
    });
    expect((await db.stockAlert.findFirstOrThrow()).email).toBe('buyer@example.com');
  });

  it('deduplicates a repeat subscription for the same guest phone', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 0 }] });
    const variant = await variantOf(product.id);
    await subscribeStockAlert({ variantId: variant.id, userId: null, phone: '+252612345678', locale: 'en' });
    expect(
      await subscribeStockAlert({
        variantId: variant.id,
        userId: null,
        phone: '+252612345678',
        locale: 'en',
      }),
    ).toEqual({ created: false });
    expect(await db.stockAlert.count()).toBe(1);
  });

  it('deduplicates by user id regardless of the contact given', async () => {
    const user = await createUser({});
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 0 }] });
    const variant = await variantOf(product.id);
    await subscribeStockAlert({ variantId: variant.id, userId: user.id, locale: 'en' });
    expect(
      await subscribeStockAlert({
        variantId: variant.id,
        userId: user.id,
        email: 'other@example.com',
        locale: 'en',
      }),
    ).toEqual({ created: false });
    expect(await db.stockAlert.count()).toBe(1);
  });

  it('allows a fresh subscription once the previous one was notified', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 0 }] });
    const variant = await variantOf(product.id);
    await subscribeStockAlert({ variantId: variant.id, userId: null, phone: '+252612345678', locale: 'en' });
    await db.stockAlert.updateMany({ data: { notifiedAt: new Date() } });
    expect(
      await subscribeStockAlert({
        variantId: variant.id,
        userId: null,
        phone: '+252612345678',
        locale: 'en',
      }),
    ).toEqual({ created: true });
    expect(await db.stockAlert.count()).toBe(2);
  });

  it('keeps alerts for different variants apart', async () => {
    const product = await createProduct({
      variants: [
        { priceUsdCents: 1000, stock: 0 },
        { priceUsdCents: 2000, stock: 0 },
      ],
    });
    const variants = await db.productVariant.findMany({
      where: { productId: product.id },
      orderBy: { position: 'asc' },
    });
    await subscribeStockAlert({
      variantId: variants[0]!.id,
      userId: null,
      phone: '+252612345678',
      locale: 'en',
    });
    await subscribeStockAlert({
      variantId: variants[1]!.id,
      userId: null,
      phone: '+252612345678',
      locale: 'en',
    });
    expect(await db.stockAlert.count()).toBe(2);
  });

  it('rejects an unknown variant with PRODUCT_UNAVAILABLE', async () => {
    await expect(
      subscribeStockAlert({ variantId: 'nope', userId: null, phone: '+252612345678', locale: 'en' }),
    ).rejects.toMatchObject({ code: 'PRODUCT_UNAVAILABLE' });
  });

  it('rejects a guest subscription with neither phone nor email', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 0 }] });
    const variant = await variantOf(product.id);
    await expect(
      subscribeStockAlert({ variantId: variant.id, userId: null, locale: 'en' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
