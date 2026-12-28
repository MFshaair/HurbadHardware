'use server';

import { revalidateTag } from 'next/cache';
import { createAction } from '@/lib/action';
import { serializeForAudit } from '@/features/admin/audit';
import { completeUploadSchema, deleteMediaSchema, reorderMediaSchema } from './schemas';
import { completeUpload, deleteMedia, reorderMedia, type CompletedMedia } from './service';

export const adminCompleteUpload = createAction({
  schema: completeUploadSchema,
  auth: 'manager',
  audit: {
    entityType: 'ProductMedia',
    action: 'CREATE',
    entityId: (_input, out: CompletedMedia) => out.id,
  },
  handler: async (input, ctx) => {
    const media = await completeUpload(input);
    ctx.audit.setAfter(serializeForAudit({ ...media, productId: input.productId }));
    revalidateTag(`product:${input.productId}`);
    return media;
  },
});

export const adminReorderMedia = createAction({
  schema: reorderMediaSchema,
  auth: 'manager',
  audit: { entityType: 'Product', action: 'UPDATE', entityId: (input) => input.productId },
  handler: async (input, ctx) => {
    ctx.audit.setAfter(serializeForAudit({ productId: input.productId, order: input.order }));
    await reorderMedia(input.productId, input.order);
    revalidateTag(`product:${input.productId}`);
    return { ok: true as const };
  },
});

export const adminDeleteMedia = createAction({
  schema: deleteMediaSchema,
  auth: 'manager',
  audit: { entityType: 'ProductMedia', action: 'DELETE', entityId: (input) => input.mediaId },
  handler: async (input, ctx) => {
    const media = await deleteMedia(input.mediaId);
    ctx.audit.setBefore(serializeForAudit({ ...media }));
    revalidateTag(`product:${media.productId}`);
    return { ok: true as const };
  },
});
