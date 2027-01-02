import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { createOrder, createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import { recomputeFbt } from '@/features/catalog/fbt';

const NOW = new Date('2026-09-13T00:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

async function variantOf(productId: string) {
  return db.productVariant.findFirstOrThrow({ where: { productId } });
}

describe('recomputeFbt', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('counts co-purchases within 180 days for CONFIRMED+ orders and writes symmetric pairs', async () => {
    // Sequential, not Promise.all: createProduct() defaults every call to the same
    // test-category/test-brand natural-key upsert, which races under concurrency.
    const phone = await createProduct({ sku: 'PH-1' });
    const cover = await createProduct({ sku: 'CV-1' });
    const charger = await createProduct({ sku: 'CH-1' });
    const phoneVariant = await variantOf(phone.id);
    const coverVariant = await variantOf(cover.id);
    const chargerVariant = await variantOf(charger.id);
    const itemsFor = (...variants: { id: string }[]) =>
      variants.map((v) => ({ variantId: v.id, quantity: 1, unitPriceUsdCents: 1000 }));

    await createOrder({
      status: 'DELIVERED',
      createdAt: daysAgo(10),
      items: itemsFor(phoneVariant, coverVariant),
    });
    await createOrder({
      status: 'CONFIRMED',
      createdAt: daysAgo(20),
      items: itemsFor(phoneVariant, coverVariant),
    });
    await createOrder({
      status: 'SHIPPED',
      createdAt: daysAgo(30),
      items: itemsFor(phoneVariant, chargerVariant),
    });
    // excluded: not CONFIRMED+
    await createOrder({
      status: 'CANCELLED',
      createdAt: daysAgo(5),
      items: itemsFor(phoneVariant, chargerVariant),
    });
    // excluded: outside the window
    await createOrder({
      status: 'DELIVERED',
      createdAt: daysAgo(200),
      items: itemsFor(coverVariant, chargerVariant),
    });

    const { pairs } = await recomputeFbt(NOW);
    // (phone, cover) and (phone, charger), each stored in both directions
    expect(pairs).toBe(4);

    const phoneCover = await db.frequentlyBoughtTogether.findUniqueOrThrow({
      where: { productAId_productBId: { productAId: phone.id, productBId: cover.id } },
    });
    expect(phoneCover.score).toBe(2);
    const reverse = await db.frequentlyBoughtTogether.findUniqueOrThrow({
      where: { productAId_productBId: { productAId: cover.id, productBId: phone.id } },
    });
    expect(reverse.score).toBe(2);
    expect(
      await db.frequentlyBoughtTogether.count({ where: { productAId: charger.id, productBId: cover.id } }),
    ).toBe(0);
  });

  it('replaces the previous table contents on each run', async () => {
    const a = await createProduct({ sku: 'X-1' });
    const b = await createProduct({ sku: 'Y-1' });
    await db.frequentlyBoughtTogether.create({ data: { productAId: a.id, productBId: b.id, score: 99 } });
    await recomputeFbt(NOW);
    expect(await db.frequentlyBoughtTogether.count()).toBe(0);
  });
});
