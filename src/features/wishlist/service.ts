import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';

export async function toggleWishlistItem(
  userId: string,
  productId: string,
): Promise<{ inWishlist: boolean }> {
  const product = await db.product.findFirst({
    where: { id: productId, deletedAt: null },
    select: { id: true },
  });
  if (!product) throw new AppError('NOT_FOUND', 'Product not found', { productId }, 404);

  const existing = await db.wishlistItem.findUnique({ where: { userId_productId: { userId, productId } } });
  if (existing) {
    await db.wishlistItem.delete({ where: { userId_productId: { userId, productId } } });
    return { inWishlist: false };
  }
  await db.wishlistItem.create({ data: { userId, productId } });
  return { inWishlist: true };
}

export async function isInWishlist(userId: string, productId: string): Promise<boolean> {
  return (await db.wishlistItem.count({ where: { userId, productId } })) > 0;
}

export async function listWishlistProductIds(userId: string): Promise<string[]> {
  const rows = await db.wishlistItem.findMany({
    where: { userId, product: { deletedAt: null } },
    orderBy: { createdAt: 'desc' },
    select: { productId: true },
  });
  return rows.map((r) => r.productId);
}
