import { z } from 'zod';

export const adjustStockSchema = z.object({
  variantId: z.cuid2(),
  warehouseId: z.cuid2(),
  delta: z
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((n) => n !== 0, 'Delta must not be zero'),
  reason: z.enum(['RECEIVE', 'ADJUSTMENT', 'DAMAGE']),
  reference: z.string().trim().max(80).optional(),
});
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

export const transferStockSchema = z
  .object({
    variantId: z.cuid2(),
    fromWarehouseId: z.cuid2(),
    toWarehouseId: z.cuid2(),
    quantity: z.number().int().min(1).max(100_000),
    reference: z.string().trim().max(80).optional(),
  })
  .refine((i) => i.fromWarehouseId !== i.toWarehouseId, {
    path: ['toWarehouseId'],
    message: 'Source and destination must differ',
  });
export type TransferStockInput = z.infer<typeof transferStockSchema>;

export const setLowStockThresholdSchema = z.object({
  variantId: z.cuid2(),
  lowStockThreshold: z.number().int().min(0).max(10_000),
});
export type SetLowStockThresholdInput = z.infer<typeof setLowStockThresholdSchema>;

export const inventoryLedgerSchema = z.object({
  variantId: z.cuid2().optional(),
  warehouseId: z.cuid2().optional(),
  type: z
    .enum(['RECEIVE', 'SALE', 'RETURN', 'ADJUSTMENT', 'TRANSFER_OUT', 'TRANSFER_IN', 'DAMAGE'])
    .optional(),
  dateFrom: z.iso.datetime().optional(),
  dateTo: z.iso.datetime().optional(),
  page: z.number().int().min(1).default(1),
});
export type InventoryLedgerInput = z.infer<typeof inventoryLedgerSchema>;
