'use server';

import { revalidateTag } from 'next/cache';
import { createAction } from '@/lib/action';
import { serializeForAudit } from '@/features/admin/audit';
import {
  adminProductInputSchema,
  archiveProductSchema,
  bulkSetProductStatusSchema,
  moveCategorySchema,
  setProductStatusSchema,
  upsertAttributeSchema,
  upsertAttributeSetSchema,
  upsertBrandSchema,
  upsertCategorySchema,
} from './schemas';
import {
  adminUpsertProduct as upsertProductService,
  archiveProduct,
  moveCategory,
  setProductStatus,
  upsertAttribute,
  upsertAttributeSet,
  upsertBrand,
  upsertCategory,
} from './service';
import { revalidateProduct } from './revalidate';

export const adminUpsertProduct = createAction({
  schema: adminProductInputSchema,
  auth: 'manager',
  audit: {
    entityType: 'Product',
    action: 'UPDATE',
    entityId: (_input, out: { id: string; slug: string }) => out.id,
  },
  handler: async (input, ctx) => {
    const { id, slug, before, after } = await upsertProductService(input);
    if (before) {
      ctx.audit.setBefore(serializeForAudit({ ...(before as Record<string, unknown>) }));
    } else {
      ctx.audit.setAction('CREATE');
    }
    ctx.audit.setAfter(serializeForAudit({ ...(after as Record<string, unknown>) }));
    revalidateProduct(id, input.categoryId, input.brandId);
    return { id, slug };
  },
});

export const adminSetProductStatus = createAction({
  schema: setProductStatusSchema,
  auth: 'manager',
  audit: { entityType: 'Product', action: 'STATUS_CHANGE', entityId: (input) => input.productId },
  handler: async (input, ctx) => {
    const { before, after } = await setProductStatus(input.productId, input.status);
    ctx.audit.setBefore({ status: before.status });
    ctx.audit.setAfter({ from: before.status, to: after.status, note: null });
    revalidateProduct(after.id, after.categoryId, after.brandId);
    return { id: after.id, status: after.status };
  },
});

export const adminBulkSetProductStatus = createAction({
  schema: bulkSetProductStatusSchema,
  auth: 'manager',
  audit: { entityType: 'Product', action: 'STATUS_CHANGE', entityId: (input) => input.productIds.join(',') },
  handler: async (input, ctx) => {
    const results = [];
    for (const productId of input.productIds) results.push(await setProductStatus(productId, input.status));
    ctx.audit.setBefore({ products: results.map((r) => ({ id: r.before.id, status: r.before.status })) });
    ctx.audit.setAfter({ from: null, to: input.status, note: `bulk (${results.length})` });
    for (const r of results) revalidateProduct(r.after.id, r.after.categoryId, r.after.brandId);
    return { updated: results.length };
  },
});

export const adminArchiveProduct = createAction({
  schema: archiveProductSchema,
  auth: 'manager',
  audit: { entityType: 'Product', action: 'DELETE', entityId: (input) => input.productId },
  handler: async (input, ctx) => {
    const { before, after } = await archiveProduct(input.productId);
    ctx.audit.setBefore(serializeForAudit({ ...before }));
    ctx.audit.setAfter(serializeForAudit({ ...after }));
    revalidateProduct(after.id, after.categoryId, after.brandId);
    return { id: after.id };
  },
});

export const adminUpsertCategory = createAction({
  schema: upsertCategorySchema,
  auth: 'manager',
  audit: {
    entityType: 'Category',
    action: 'UPDATE',
    entityId: (_input, out: { id: string; path: string }) => out.id,
  },
  handler: async (input, ctx) => {
    const { before, after } = await upsertCategory(input);
    if (before) {
      ctx.audit.setBefore(serializeForAudit({ ...before }));
    } else {
      ctx.audit.setAction('CREATE');
    }
    ctx.audit.setAfter(serializeForAudit({ ...after }));
    revalidateTag(`category:${after.id}`);
    revalidateTag('catalog');
    return { id: after.id, path: after.path };
  },
});

export const adminMoveCategory = createAction({
  schema: moveCategorySchema,
  auth: 'manager',
  audit: { entityType: 'Category', action: 'UPDATE', entityId: (input) => input.categoryId },
  handler: async (input, ctx) => {
    const { before, after, rewritten } = await moveCategory(input);
    ctx.audit.setBefore(before);
    ctx.audit.setAfter(after);
    revalidateTag(`category:${input.categoryId}`);
    revalidateTag('catalog');
    return { rewritten };
  },
});

export const adminUpsertBrand = createAction({
  schema: upsertBrandSchema,
  auth: 'manager',
  audit: { entityType: 'Brand', action: 'UPDATE', entityId: (_input, out: { id: string }) => out.id },
  handler: async (input, ctx) => {
    const { before, after } = await upsertBrand(input);
    if (before) {
      ctx.audit.setBefore(serializeForAudit({ ...before }));
    } else {
      ctx.audit.setAction('CREATE');
    }
    ctx.audit.setAfter(serializeForAudit({ ...after }));
    revalidateTag(`brand:${after.id}`);
    revalidateTag('catalog');
    return { id: after.id };
  },
});

export const adminUpsertAttribute = createAction({
  schema: upsertAttributeSchema,
  auth: 'manager',
  audit: { entityType: 'Attribute', action: 'UPDATE', entityId: (_input, out: { id: string }) => out.id },
  handler: async (input, ctx) => {
    const { before, after } = await upsertAttribute(input);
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

export const adminUpsertAttributeSet = createAction({
  schema: upsertAttributeSetSchema,
  auth: 'manager',
  audit: { entityType: 'AttributeSet', action: 'UPDATE', entityId: (_input, out: { id: string }) => out.id },
  handler: async (input, ctx) => {
    const { before, after } = await upsertAttributeSet(input);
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
