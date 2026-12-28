'use server';

import { createAction } from '@/lib/action';
import { verifyHuman } from '@/lib/human';
import { listReviewsSchema, submitReviewSchema, voteReviewHelpfulSchema } from './schemas';
import { submitReviewService, toggleHelpful } from './service';
import { listReviewsQuery } from './queries';

export const listReviews = createAction({
  schema: listReviewsSchema,
  auth: 'public',
  handler: (input, ctx) => listReviewsQuery({ ...input, viewerId: ctx.userId }),
});

export const submitReview = createAction({
  schema: submitReviewSchema,
  auth: 'user',
  ratelimit: { key: 'review:user', limit: 5, windowSeconds: 86_400, by: 'user' },
  handler: async (input, ctx) => {
    await verifyHuman(ctx);
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return submitReviewService(ctx.userId, input);
  },
});

export const voteReviewHelpful = createAction({
  schema: voteReviewHelpfulSchema,
  auth: 'user',
  handler: (input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return toggleHelpful(ctx.userId, input.reviewId);
  },
});
