'use server';

import { revalidateTag } from 'next/cache';
import { createAction } from '@/lib/action';
import { statusChange } from '@/features/admin/audit';
import { moderateReviewSchema } from './admin-schemas';
import { moderateReview } from './service';

export const adminModerateReview = createAction({
  schema: moderateReviewSchema,
  auth: 'staff',
  audit: { entityType: 'Review', action: 'STATUS_CHANGE', entityId: (input) => input.reviewId },
  handler: async (input, ctx) => {
    const { before, after } = await moderateReview(input);
    ctx.audit.setBefore({ status: before.status });
    ctx.audit.setAfter(statusChange(before.status, after.status, input.note ?? null));
    revalidateTag(`product:${after.productId}`);
    return { id: after.id, status: after.status };
  },
});
