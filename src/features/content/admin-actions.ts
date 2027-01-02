'use server';

import { revalidateTag } from 'next/cache';
import { createAction } from '@/lib/action';
import { serializeForAudit } from '@/features/admin/audit';
import { upsertBannerSchema, upsertCollectionSchema, upsertContentPageSchema } from './schemas';
import { upsertBanner, upsertCollection, upsertContentPage } from './service';

export const adminUpsertBanner = createAction({
  schema: upsertBannerSchema,
  auth: 'manager',
  audit: { entityType: 'Banner', action: 'UPDATE', entityId: (_input, out: { id: string }) => out.id },
  handler: async (input, ctx) => {
    const { before, after } = await upsertBanner(input);
    if (before) {
      ctx.audit.setBefore(serializeForAudit({ ...before }));
    } else {
      ctx.audit.setAction('CREATE');
    }
    ctx.audit.setAfter(serializeForAudit({ ...after }));
    revalidateTag('catalog');
    return { id: after.id };
  },
});

export const adminUpsertCollection = createAction({
  schema: upsertCollectionSchema,
  auth: 'manager',
  audit: { entityType: 'Collection', action: 'UPDATE', entityId: (_input, out: { id: string }) => out.id },
  handler: async (input, ctx) => {
    const { before, after } = await upsertCollection(input);
    if (before) {
      ctx.audit.setBefore(serializeForAudit({ ...before }));
    } else {
      ctx.audit.setAction('CREATE');
    }
    ctx.audit.setAfter(serializeForAudit({ ...after }));
    revalidateTag('catalog');
    return { id: after.id };
  },
});

export const adminUpsertContentPage = createAction({
  schema: upsertContentPageSchema,
  auth: 'manager',
  audit: {
    entityType: 'ContentPage',
    action: 'UPDATE',
    entityId: (_input, out: { id: string; slug: string }) => out.id,
  },
  handler: async (input, ctx) => {
    const { before, after } = await upsertContentPage(input);
    if (before) {
      ctx.audit.setBefore(serializeForAudit({ ...before }));
    } else {
      ctx.audit.setAction('CREATE');
    }
    ctx.audit.setAfter(serializeForAudit({ ...after }));
    revalidateTag(`content:${after.slug}`);
    return { id: after.id, slug: after.slug };
  },
});
