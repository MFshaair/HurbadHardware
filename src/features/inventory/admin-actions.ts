'use server';

import { revalidateTag } from 'next/cache';
import { createAction } from '@/lib/action';
import { AppError } from '@/lib/errors';
import { getStorage } from '@/lib/providers';
import { db } from '@/lib/db';
import {
  adjustStockSchema,
  inventoryLedgerSchema,
  setLowStockThresholdSchema,
  transferStockSchema,
} from './schemas';
import { adjustStock, setLowStockThreshold, transferStock } from './service';
import { movementsCsv } from './admin-queries';

async function productIdOfVariant(variantId: string): Promise<string> {
  const v = await db.productVariant.findUnique({ where: { id: variantId }, select: { productId: true } });
  if (!v) throw new AppError('NOT_FOUND', 'Variant not found', undefined, 404);
  return v.productId;
}

export const adminAdjustStock = createAction({
  schema: adjustStockSchema,
  auth: 'staff',
  audit: {
    entityType: 'InventoryLevel',
    action: 'UPDATE',
    entityId: (input) => `${input.variantId}:${input.warehouseId}`,
  },
  handler: async (input, ctx) => {
    const result = await adjustStock(input, ctx.userId ?? '');
    ctx.audit.setBefore(result.before);
    ctx.audit.setAfter({
      ...result.after,
      delta: input.delta,
      reason: input.reason,
      reference: input.reference ?? null,
    });
    revalidateTag(`product:${await productIdOfVariant(input.variantId)}`);
    return result;
  },
});

export const adminTransferStock = createAction({
  schema: transferStockSchema,
  auth: 'staff',
  audit: { entityType: 'InventoryLevel', action: 'UPDATE', entityId: (input) => input.variantId },
  handler: async (input, ctx) => {
    const result = await transferStock(input, ctx.userId ?? '');
    ctx.audit.setBefore({ fromWarehouseId: input.fromWarehouseId, toWarehouseId: input.toWarehouseId });
    ctx.audit.setAfter({
      quantity: input.quantity,
      reference: result.reference,
      from: result.from,
      to: result.to,
    });
    revalidateTag(`product:${await productIdOfVariant(input.variantId)}`);
    return result;
  },
});

export const adminSetLowStockThreshold = createAction({
  schema: setLowStockThresholdSchema,
  auth: 'staff',
  audit: { entityType: 'ProductVariant', action: 'UPDATE', entityId: (input) => input.variantId },
  handler: async (input, ctx) => {
    const { before, after } = await setLowStockThreshold(input.variantId, input.lowStockThreshold);
    ctx.audit.setBefore({ lowStockThreshold: before });
    ctx.audit.setAfter({ lowStockThreshold: after });
    revalidateTag(`product:${await productIdOfVariant(input.variantId)}`);
    return { lowStockThreshold: after };
  },
});

export const adminExportMovementsCsv = createAction({
  schema: inventoryLedgerSchema,
  auth: 'manager',
  audit: { entityType: 'Report', action: 'EXPORT', entityId: () => 'inventory-movements' },
  handler: async (input, ctx) => {
    const csv = await movementsCsv(input);
    const key = `reports/inventory-movements-${new Date().toISOString().slice(0, 19).replaceAll(':', '')}.csv`;
    const storage = getStorage();
    await storage.put(key, Buffer.from(csv, 'utf8'), 'text/csv; charset=utf-8');
    const url = await storage.presignDownload(key, 900, key.split('/').pop());
    ctx.audit.setAfter({ key, filters: input, rows: csv.split('\r\n').length - 2 });
    return { url, key };
  },
});
