import { db } from '@/lib/db';

/** Pairs from orders in CONFIRMED+ over the last 180 days. */
export const FBT_WINDOW_DAYS = 180;
const COUNTED_STATUSES = ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;

/** Recomputes FrequentlyBoughtTogether from co-purchased OrderItem pairs. Returns the number of pairs written. */
export async function recomputeFbt(now: Date = new Date()): Promise<{ pairs: number }> {
  const since = new Date(now.getTime() - FBT_WINDOW_DAYS * 86_400_000);

  const items = await db.orderItem.findMany({
    where: { order: { status: { in: [...COUNTED_STATUSES] }, createdAt: { gte: since, lte: now } } },
    select: { orderId: true, productId: true },
  });

  // Distinct products per order, then every unordered pair.
  const byOrder = new Map<string, Set<string>>();
  for (const i of items) {
    const set = byOrder.get(i.orderId) ?? new Set<string>();
    set.add(i.productId);
    byOrder.set(i.orderId, set);
  }

  const scores = new Map<string, number>();
  for (const products of byOrder.values()) {
    const ids = [...products].sort();
    for (let a = 0; a < ids.length; a += 1) {
      for (let b = a + 1; b < ids.length; b += 1) {
        const key = `${ids[a]}|${ids[b]}`;
        scores.set(key, (scores.get(key) ?? 0) + 1);
      }
    }
  }

  const computedAt = now;
  // Store both directions so a future `getFrequentlyBoughtTogether(productId)` is a single indexed lookup.
  const rows = [...scores.entries()].flatMap(([key, score]) => {
    const [productAId, productBId] = key.split('|');
    if (!productAId || !productBId) return [];
    return [
      { productAId, productBId, score, computedAt },
      { productAId: productBId, productBId: productAId, score, computedAt },
    ];
  });

  await db.$transaction(async (tx) => {
    await tx.frequentlyBoughtTogether.deleteMany({});
    for (let i = 0; i < rows.length; i += 1000) {
      await tx.frequentlyBoughtTogether.createMany({ data: rows.slice(i, i + 1000), skipDuplicates: true });
    }
  });

  return { pairs: rows.length };
}
