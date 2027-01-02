'use server';

import { revalidateTag } from 'next/cache';
import { createAction } from '@/lib/action';
import { serializeForAudit, statusChange } from '@/features/admin/audit';
import { setPromotionStatusSchema, upsertPromotionSchema } from './promotions-schemas';
import { setPromotionStatus, upsertPromotion } from './promotions-admin';

export const adminUpsertPromotion = createAction({
  schema: upsertPromotionSchema,
  auth: 'manager',
  audit: { entityType: 'Promotion', action: 'UPDATE', entityId: (_input, out: { id: string }) => out.id },
  handler: async (input, ctx) => {
    const { before, after, productId } = await upsertPromotion(input);
    if (before) {
      ctx.audit.setBefore(serializeForAudit({ ...before }));
    } else {
      ctx.audit.setAction('CREATE');
    }
    ctx.audit.setAfter(serializeForAudit({ ...after }));
    if (productId) revalidateTag(`product:${productId}`);
    revalidateTag('catalog');
    return { id: after.id };
  },
});

export const adminSetPromotionStatus = createAction({
  schema: setPromotionStatusSchema,
  auth: 'manager',
  audit: { entityType: 'Promotion', action: 'STATUS_CHANGE', entityId: (input) => input.promotionId },
  handler: async (input, ctx) => {
    const { before, after, productId } = await setPromotionStatus(input.promotionId, input.status);
    ctx.audit.setBefore({ status: before });
    ctx.audit.setAfter(statusChange(before, after, null));
    if (productId) revalidateTag(`product:${productId}`);
    revalidateTag('catalog');
    return { status: after };
  },
});
