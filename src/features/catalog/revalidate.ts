import { revalidateTag } from 'next/cache';

/**
 * Plain helper, deliberately not exported from admin-actions.ts: Next.js requires every export of
 * a 'use server' file to be an async function (a Server Action), so a synchronous cache-invalidation
 * helper can never live there — it only surfaced once a client component (ProductsTable) actually
 * imported something from that module, which is when `pnpm build` first analyses its exports.
 */
export function revalidateProduct(productId: string, categoryId?: string, brandId?: string | null): void {
  revalidateTag(`product:${productId}`);
  if (categoryId) revalidateTag(`category:${categoryId}`);
  if (brandId) revalidateTag(`brand:${brandId}`);
  revalidateTag('catalog');
}
