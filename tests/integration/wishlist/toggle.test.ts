import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { isInWishlist, listWishlistProductIds, toggleWishlistItem } from '@/features/wishlist/service';
import { createProduct, createUser } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

describe('wishlist service', () => {
  beforeEach(truncateAll);

  it('toggles on and off and reports the resulting state', async () => {
    const user = await createUser({});
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });

    expect(await toggleWishlistItem(user.id, product.id)).toEqual({ inWishlist: true });
    expect(await db.wishlistItem.count()).toBe(1);
    expect(await isInWishlist(user.id, product.id)).toBe(true);

    expect(await toggleWishlistItem(user.id, product.id)).toEqual({ inWishlist: false });
    expect(await db.wishlistItem.count()).toBe(0);
    expect(await isInWishlist(user.id, product.id)).toBe(false);
  });

  it('is per user — one user toggling does not affect another', async () => {
    const [a, b] = await Promise.all([createUser({}), createUser({})]);
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    await toggleWishlistItem(a.id, product.id);
    expect(await isInWishlist(b.id, product.id)).toBe(false);
    expect(await listWishlistProductIds(b.id)).toEqual([]);
  });

  it('rejects an unknown or soft-deleted product with NOT_FOUND', async () => {
    const user = await createUser({});
    await expect(toggleWishlistItem(user.id, 'nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    await db.product.update({ where: { id: product.id }, data: { deletedAt: new Date() } });
    await expect(toggleWishlistItem(user.id, product.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('listWishlistProductIds returns newest first', async () => {
    const user = await createUser({});
    const first = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const second = await createProduct({ variants: [{ priceUsdCents: 2000, stock: 5 }] });
    await toggleWishlistItem(user.id, first.id);
    await db.wishlistItem.updateMany({
      where: { productId: first.id },
      data: { createdAt: new Date(Date.now() - 60_000) },
    });
    await toggleWishlistItem(user.id, second.id);

    expect(await listWishlistProductIds(user.id)).toEqual([second.id, first.id]);
  });

  it('toggling twice concurrently ends in a consistent state', async () => {
    const user = await createUser({});
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    await Promise.allSettled([
      toggleWishlistItem(user.id, product.id),
      toggleWishlistItem(user.id, product.id),
    ]);
    expect(await db.wishlistItem.count()).toBeLessThanOrEqual(1);
  });
});
