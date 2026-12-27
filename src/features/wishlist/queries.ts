import { resolveRequestContext } from '@/lib/action-context';
import { getProductCards } from '@/features/catalog';
import type { ProductCardDTO } from '@/features/catalog';
import { listWishlistProductIds } from './service';

export async function getWishlist(): Promise<ProductCardDTO[]> {
  const ctx = await resolveRequestContext();
  if (ctx.userId === null) return [];
  const ids = await listWishlistProductIds(ctx.userId);
  if (ids.length === 0) return [];
  return getProductCards(ids, ctx.locale, ctx.currency, ctx.country);
}

export async function getWishlistProductIdSet(userId: string | null): Promise<Set<string>> {
  if (userId === null) return new Set();
  return new Set(await listWishlistProductIds(userId));
}
