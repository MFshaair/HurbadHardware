import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { storage } from '@/lib/providers';
import { displayAuthorName, type ReviewDTO } from './dto';
import type { submitReviewSchema } from './schemas';

export const REVIEWS_PAGE_SIZE = 10;

/** C9: only a customer with a DELIVERED order containing the product may review it. */
export async function isEligibleToReview(
  userId: string,
  productId: string,
): Promise<{ eligible: boolean; orderItemId: string | null }> {
  const item = await db.orderItem.findFirst({
    where: { productId, order: { userId, status: 'DELIVERED' } },
    orderBy: { order: { deliveredAt: 'desc' } },
    select: { id: true },
  });
  return { eligible: item !== null, orderItemId: item?.id ?? null };
}

/** 03 §1: ratingAvg/ratingCount are derived from APPROVED reviews only, recomputed in the same
 * transaction as whatever changed review status (submission doesn't move it; moderation does). */
export async function recomputeRating(productId: string, tx: Prisma.TransactionClient): Promise<void> {
  const agg = await tx.review.aggregate({
    where: { productId, status: 'APPROVED' },
    _avg: { rating: true },
    _count: { _all: true },
  });
  await tx.product.update({
    where: { id: productId },
    data: { ratingAvg: agg._avg.rating ?? 0, ratingCount: agg._count._all },
  });
}

interface ReviewRow {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  imageKeys: string[];
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  createdAt: Date;
  user: { name: string | null };
  votes: { userId: string }[];
}

export function toReviewDTO(row: ReviewRow, viewerId: string | null): ReviewDTO {
  return {
    id: row.id,
    rating: row.rating,
    title: row.title,
    body: row.body,
    imageUrls: row.imageKeys.map((k) => storage.publicUrl(k)),
    authorName: displayAuthorName(row.user.name),
    isVerifiedPurchase: row.isVerifiedPurchase,
    helpfulCount: row.helpfulCount,
    votedByMe: viewerId !== null && row.votes.some((v) => v.userId === viewerId),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function submitReviewService(
  userId: string,
  input: z.infer<typeof submitReviewSchema>,
): Promise<ReviewDTO> {
  const existing = await db.review.findUnique({
    where: { productId_userId: { productId: input.productId, userId } },
    select: { id: true },
  });
  if (existing) throw new AppError('REVIEW_ALREADY_EXISTS', 'You have already reviewed this product');

  const { eligible, orderItemId } = await isEligibleToReview(userId, input.productId);
  if (!eligible) {
    throw new AppError(
      'REVIEW_NOT_ELIGIBLE',
      'Only customers with a delivered order can review this product',
    );
  }

  // Never trust client-supplied keys: keep only keys in this customer's own namespace for this product.
  const prefix = `reviews/${input.productId}/${userId}/`;
  const imageKeys = (input.imageKeys ?? []).filter((k) => k.startsWith(prefix));

  const created = await db.review.create({
    data: {
      productId: input.productId,
      userId,
      orderItemId,
      rating: input.rating,
      title: input.title ?? null,
      body: input.body,
      imageKeys,
      status: 'PENDING',
      isVerifiedPurchase: true,
    },
    include: { user: { select: { name: true } } },
  });
  return toReviewDTO({ ...created, votes: [] }, userId);
}

export async function toggleHelpful(userId: string, reviewId: string): Promise<{ helpfulCount: number }> {
  return db.$transaction(async (tx) => {
    const review = await tx.review.findFirst({
      where: { id: reviewId, status: 'APPROVED' },
      select: { id: true },
    });
    if (!review) throw new AppError('NOT_FOUND', 'Review not found', undefined, 404);
    const vote = await tx.reviewVote.findUnique({ where: { reviewId_userId: { reviewId, userId } } });
    if (vote) {
      await tx.reviewVote.delete({ where: { reviewId_userId: { reviewId, userId } } });
      const updated = await tx.review.update({
        where: { id: reviewId },
        data: { helpfulCount: { decrement: 1 } },
        select: { helpfulCount: true },
      });
      return { helpfulCount: Math.max(0, updated.helpfulCount) };
    }
    await tx.reviewVote.create({ data: { reviewId, userId } });
    const updated = await tx.review.update({
      where: { id: reviewId },
      data: { helpfulCount: { increment: 1 } },
      select: { helpfulCount: true },
    });
    return { helpfulCount: updated.helpfulCount };
  });
}

export async function moderateReview(input: {
  reviewId: string;
  status: 'APPROVED' | 'REJECTED';
  note?: string;
}) {
  return db.$transaction(async (tx) => {
    const before = await tx.review.findUnique({ where: { id: input.reviewId } });
    if (!before) throw new AppError('NOT_FOUND', 'Review not found', undefined, 404);
    const after = await tx.review.update({
      where: { id: input.reviewId },
      data: { status: input.status, moderationNote: input.note ?? null },
    });
    // recomputeRating counts only APPROVED reviews, so it must run on approve and on un-approve.
    await recomputeRating(before.productId, tx);
    return { before, after };
  });
}
