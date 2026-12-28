import { z } from 'zod';

export const REVIEW_SORTS = ['recent', 'helpful', 'rating_desc', 'rating_asc'] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number];

export const listReviewsSchema = z.object({
  productId: z.cuid2(),
  page: z.coerce.number().int().min(1).default(1),
  sort: z.enum(REVIEW_SORTS).default('recent'),
});

// No token field: verifyHuman(ctx) is the invisible, server-side BotID check (RECONCILIATION I6,
// @/lib/human) — src/lib/turnstile.ts is superseded, dead code kept only for its own unit test.
export const submitReviewSchema = z.object({
  productId: z.cuid2(),
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  body: z.string().trim().min(20).max(2000),
  imageKeys: z.array(z.string().max(300)).max(5).optional(),
});

export const voteReviewHelpfulSchema = z.object({ reviewId: z.cuid2() });
