import { describe, it, expect, beforeEach, vi } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import { inngest } from '@/lib/inngest/client';
import {
  adminAdjustStock,
  adminSetLowStockThreshold,
  adminTransferStock,
} from '@/features/inventory/admin-actions';

describe('inventory admin actions', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
    vi.restoreAllMocks();
  });

  it('adjusts stock, writes a movement, and emits inventory/restocked only on 0 → >0', async () => {
    const send = vi.spyOn(inngest, 'send').mockResolvedValue({ ids: [] });
    const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 0 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    const warehouse = await db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });

    const first = await callAs('STAFF', adminAdjustStock, {
      variantId: variant.id,
      warehouseId: warehouse.id,
      delta: 5,
      reason: 'RECEIVE',
      reference: 'PO-1',
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data.after.onHand).toBe(5);
    expect(first.data.restocked).toBe(true);
    expect(send).toHaveBeenCalledWith({
      name: 'inventory/restocked',
      data: { variantId: variant.id, warehouseId: warehouse.id, available: 5 },
    });

    const movement = await db.stockMovement.findFirstOrThrow({
      where: { variantId: variant.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(movement.type).toBe('RECEIVE');
    expect(movement.quantity).toBe(5);
    expect(movement.reference).toBe('PO-1');
    expect(movement.actorId).not.toBeNull();

    send.mockClear();
    const second = await callAs('STAFF', adminAdjustStock, {
      variantId: variant.id,
      warehouseId: warehouse.id,
      delta: 3,
      reason: 'ADJUSTMENT',
    });
    expect(second.ok && second.data.restocked).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses to drive on-hand negative', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 2 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    const warehouse = await db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });
    const res = await callAs('STAFF', adminAdjustStock, {
      variantId: variant.id,
      warehouseId: warehouse.id,
      delta: -5,
      reason: 'DAMAGE',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('STOCK_INSUFFICIENT');
  });

  it('transfers stock as two movements in one transaction', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    const from = await db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });
    const to = await db.warehouse.findUniqueOrThrow({ where: { code: 'NBO' } });

    const res = await callAs('STAFF', adminTransferStock, {
      variantId: variant.id,
      fromWarehouseId: from.id,
      toWarehouseId: to.id,
      quantity: 4,
      reference: 'TR-1',
    });
    expect(res.ok).toBe(true);
    const movements = await db.stockMovement.findMany({
      where: { variantId: variant.id },
      orderBy: { type: 'asc' },
    });
    expect(movements.map((m) => [m.type, m.quantity])).toEqual([
      ['TRANSFER_OUT', -4],
      ['TRANSFER_IN', 4],
    ]);
    const levels = await db.inventoryLevel.findMany({ where: { variantId: variant.id } });
    expect(levels.find((l) => l.warehouseId === from.id)?.onHand).toBe(6);
    expect(levels.find((l) => l.warehouseId === to.id)?.onHand).toBe(4);

    const same = await callAs('STAFF', adminTransferStock, {
      variantId: variant.id,
      fromWarehouseId: from.id,
      toWarehouseId: from.id,
      quantity: 1,
    });
    expect(same.ok).toBe(false);
    const tooMany = await callAs('STAFF', adminTransferStock, {
      variantId: variant.id,
      fromWarehouseId: from.id,
      toWarehouseId: to.id,
      quantity: 999,
    });
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.error.code).toBe('STOCK_INSUFFICIENT');
  });

  it('sets the low-stock threshold and audits it, and rejects anonymous callers', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 1 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    expect(
      (await callAs(null, adminSetLowStockThreshold, { variantId: variant.id, lowStockThreshold: 9 })).ok,
    ).toBe(false);
    expect(
      (await callAs('STAFF', adminSetLowStockThreshold, { variantId: variant.id, lowStockThreshold: 9 })).ok,
    ).toBe(true);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).lowStockThreshold).toBe(
      9,
    );
    const log = await db.auditLog.findFirstOrThrow({
      where: { entityType: 'ProductVariant', entityId: variant.id },
    });
    expect(log.after).toMatchObject({ lowStockThreshold: 9 });
  });
});
