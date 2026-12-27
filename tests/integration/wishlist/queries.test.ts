import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createProduct, createUser } from '../../fixtures/factories';
import { truncateAll } from '../truncate';
import { toggleWishlistItem } from '@/features/wishlist/service';

const ctx = {
  userId: null as string | null,
  role: null,
  amr: [] as string[],
  locale: 'en' as const,
  currency: 'USD' as const,
  country: 'SO' as const,
  cartToken: 'tok-wl-0000000000000000000000',
  ip: '127.0.0.1',
  requestId: 'req-wl',
};
vi.mock('@/lib/action-context', () => ({ resolveRequestContext: async () => ctx }));
const { getWishlist } = await import('@/features/wishlist/queries');

describe('getWishlist', () => {
  beforeEach(async () => {
    await truncateAll();
    ctx.userId = null;
  });

  it('returns an empty list for a guest', async () => {
    expect(await getWishlist()).toEqual([]);
  });

  it('returns ProductCardDTOs newest first for a signed-in user', async () => {
    const user = await createUser({});
    ctx.userId = user.id;
    const a = await createProduct({
      name: 'Alpha',
      variants: [{ priceUsdCents: 1000, stock: 5, isDefault: true }],
    });
    const b = await createProduct({
      name: 'Beta',
      variants: [{ priceUsdCents: 2000, stock: 5, isDefault: true }],
    });
    await toggleWishlistItem(user.id, a.id);
    await toggleWishlistItem(user.id, b.id);

    const cards = await getWishlist();
    expect(cards.map((c) => c.name)).toEqual(['Beta', 'Alpha']);
    expect(cards[0]!.price.price.currency).toBe('USD');
  });
});
