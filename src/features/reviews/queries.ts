import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import type { ReviewDTO, ReviewSummaryDTO } from './dto';
import type { ReviewSort } from './schemas';
import { REVIEWS_PAGE_SIZE, toReviewDTO } from './service';

const ORDER_BY: Record<ReviewSort, Prisma.ReviewOrderByWithRelationInput> = {
  recent: { createdAt: 'desc' },
  helpful: { helpfulCount: 'desc' },
  rating_desc: { rating: 'desc' },
  rating_asc: { rating: 'asc' },
};

/** Never matches a real id — keeps the `votes` include shape constant whether or not there's a
 * signed-in viewer, instead of a conditional `include` that would make Prisma's result a union. */
const NO_VIEWER = '__no_viewer__';

export async function getReviewSummary(productId: string): Promise<ReviewSummaryDTO> {
  const grouped = await db.review.groupBy({
    by: ['rating'],
    where: { productId, status: 'APPROVED' },
    _count: { _all: true },
  });
  const counts: ReviewSummaryDTO['counts'] = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  let total = 0;
  let sum = 0;
  for (const g of grouped) {
    const key = String(g.rating) as keyof ReviewSummaryDTO['counts'];
    counts[key] = g._count._all;
    total += g._count._all;
    sum += g.rating * g._count._all;
  }
  return { avg: total === 0 ? 0 : Math.round((sum / total) * 10) / 10, total, counts };
}

export async function listReviewsQuery(input: {
  productId: string;
  page: number;
  sort: ReviewSort;
  viewerId: string | null;
}): Promise<{ items: ReviewDTO[]; total: number; summary: ReviewSummaryDTO }> {
  const where = { productId: input.productId, status: 'APPROVED' as const };
  const [rows, total, summary] = await Promise.all([
    db.review.findMany({
      where,
      orderBy: [ORDER_BY[input.sort], { createdAt: 'desc' }],
      skip: (input.page - 1) * REVIEWS_PAGE_SIZE,
      take: REVIEWS_PAGE_SIZE,
      include: {
        user: { select: { name: true } },
        votes: { where: { userId: input.viewerId ?? NO_VIEWER }, select: { userId: true } },
      },
    }),
    db.review.count({ where }),
    getReviewSummary(input.productId),
  ]);
  return { items: rows.map((r) => toReviewDTO(r, input.viewerId)), total, summary };
}
