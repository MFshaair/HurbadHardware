import { z } from 'zod';

export const moderateReviewSchema = z.object({
  reviewId: z.cuid2(),
  status: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(300).optional(),
});

export const adminListReviewsSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING'),
  page: z.number().int().min(1).default(1),
});
export type AdminListReviewsInput = z.infer<typeof adminListReviewsSchema>;
