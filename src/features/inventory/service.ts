import { randomUUID } from 'node:crypto';
import type { CountryCode, Warehouse } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { db, type DbClient } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { inngest } from '@/lib/inngest/client';
import type { AdjustStockInput, TransferStockInput } from './schemas';

export type { DbClient };

export async function warehouseForCountry(country: CountryCode, client: DbClient = db): Promise<Warehouse> {
  const wh = await client.warehouse.findFirst({
    where: { country, isActive: true },
    orderBy: { code: 'asc' },
  });
  if (!wh) throw new AppError('DELIVERY_ZONE_UNAVAILABLE', `No active warehouse for ${country}`);
  return wh;
}

export async function getAvailableMany(
  variantIds: string[],
  warehouseId: string,
  client: DbClient = db,
  now: Date = new Date(),
): Promise<Map<string, number>> {
  const result = new Map<string, number>(variantIds.map((id) => [id, 0]));
  if (variantIds.length === 0) return result;
  const rows = await client.$queryRaw<{ variantId: string; available: number }[]>`
    SELECT il."variantId",
           GREATEST(0, il."onHand" - COALESCE((
             SELECT SUM(r."quantity")::int FROM "StockReservation" r
             WHERE r."variantId" = il."variantId" AND r."warehouseId" = il."warehouseId"
               AND r."status" = 'ACTIVE' AND r."expiresAt" > ${now}
           ), 0))::int AS available
    FROM "InventoryLevel" il
    WHERE il."warehouseId" = ${warehouseId} AND il."variantId" IN (${Prisma.join(variantIds)})`;
  for (const r of rows) result.set(r.variantId, r.available);
  return result;
}

export async function getAvailable(
  variantId: string,
  warehouseId: string,
  client: DbClient = db,
  now: Date = new Date(),
): Promise<number> {
  return (await getAvailableMany([variantId], warehouseId, client, now)).get(variantId) ?? 0;
}

export async function getAvailableForCountry(
  variantId: string,
  country: CountryCode,
  client: DbClient = db,
  now: Date = new Date(),
): Promise<number> {
  const wh = await client.warehouse.findFirst({
    where: { country, isActive: true },
    orderBy: { code: 'asc' },
  });
  if (!wh) return 0;
  return getAvailable(variantId, wh.id, client, now);
}

/**
 * Writes an InventoryLevel delta plus a signed StockMovement, and emits `inventory/restocked`
 * only when available crosses 0 → >0 (04 §11 adminAdjustStock).
 */
export async function adjustStock(input: AdjustStockInput, actorId: string) {
  const result = await db.$transaction(async (tx) => {
    const level = await tx.inventoryLevel.findUnique({
      where: { variantId_warehouseId: { variantId: input.variantId, warehouseId: input.warehouseId } },
    });
    const onHandBefore = level?.onHand ?? 0;
    const availableBefore = await getAvailable(input.variantId, input.warehouseId, tx);
    const onHandAfter = onHandBefore + input.delta;
    if (onHandAfter < 0) {
      throw new AppError('STOCK_INSUFFICIENT', 'On-hand stock cannot go below zero', {
        onHand: onHandBefore,
        delta: input.delta,
      });
    }

    await tx.inventoryLevel.upsert({
      where: { variantId_warehouseId: { variantId: input.variantId, warehouseId: input.warehouseId } },
      create: { variantId: input.variantId, warehouseId: input.warehouseId, onHand: onHandAfter },
      update: { onHand: onHandAfter },
    });
    await tx.stockMovement.create({
      data: {
        variantId: input.variantId,
        warehouseId: input.warehouseId,
        type: input.reason,
        quantity: input.delta,
        reason: input.reason,
        reference: input.reference ?? null,
        actorId: actorId || null,
      },
    });
    const availableAfter = await getAvailable(input.variantId, input.warehouseId, tx);
    return {
      before: { onHand: onHandBefore, available: availableBefore },
      after: { onHand: onHandAfter, available: availableAfter },
      restocked: availableBefore <= 0 && availableAfter > 0,
    };
  });

  if (result.restocked) {
    await inngest.send({
      name: 'inventory/restocked',
      data: { variantId: input.variantId, warehouseId: input.warehouseId, available: result.after.available },
    });
  }
  return result;
}

/** Two signed movements plus both level updates in one transaction (04 §11 adminTransferStock). */
export async function transferStock(input: TransferStockInput, actorId: string) {
  const transferId = randomUUID();
  const reference = input.reference ?? `TRANSFER-${transferId.slice(0, 8)}`;

  const result = await db.$transaction(async (tx) => {
    const fromLevel = await tx.inventoryLevel.findUnique({
      where: { variantId_warehouseId: { variantId: input.variantId, warehouseId: input.fromWarehouseId } },
    });
    const fromAvailable = await getAvailable(input.variantId, input.fromWarehouseId, tx);
    if ((fromLevel?.onHand ?? 0) < input.quantity || fromAvailable < input.quantity) {
      throw new AppError('STOCK_INSUFFICIENT', 'Not enough available stock in the source warehouse', {
        available: fromAvailable,
        requested: input.quantity,
      });
    }
    const toAvailableBefore = await getAvailable(input.variantId, input.toWarehouseId, tx);

    const from = await tx.inventoryLevel.update({
      where: { variantId_warehouseId: { variantId: input.variantId, warehouseId: input.fromWarehouseId } },
      data: { onHand: { decrement: input.quantity } },
    });
    const to = await tx.inventoryLevel.upsert({
      where: { variantId_warehouseId: { variantId: input.variantId, warehouseId: input.toWarehouseId } },
      create: { variantId: input.variantId, warehouseId: input.toWarehouseId, onHand: input.quantity },
      update: { onHand: { increment: input.quantity } },
    });
    await tx.stockMovement.createMany({
      data: [
        {
          variantId: input.variantId,
          warehouseId: input.fromWarehouseId,
          type: 'TRANSFER_OUT',
          quantity: -input.quantity,
          reason: 'TRANSFER',
          reference,
          actorId: actorId || null,
        },
        {
          variantId: input.variantId,
          warehouseId: input.toWarehouseId,
          type: 'TRANSFER_IN',
          quantity: input.quantity,
          reason: 'TRANSFER',
          reference,
          actorId: actorId || null,
        },
      ],
    });
    const toAvailableAfter = await getAvailable(input.variantId, input.toWarehouseId, tx);
    return {
      transferId,
      reference,
      from: { onHand: from.onHand },
      to: { onHand: to.onHand },
      restocked: toAvailableBefore <= 0 && toAvailableAfter > 0,
    };
  });

  if (result.restocked) {
    const available = await getAvailable(input.variantId, input.toWarehouseId);
    await inngest.send({
      name: 'inventory/restocked',
      data: { variantId: input.variantId, warehouseId: input.toWarehouseId, available },
    });
  }
  return result;
}

export async function setLowStockThreshold(variantId: string, lowStockThreshold: number) {
  const variant = await db.productVariant.findUnique({
    where: { id: variantId },
    select: { lowStockThreshold: true },
  });
  if (!variant) throw new AppError('NOT_FOUND', 'Variant not found', undefined, 404);
  await db.productVariant.update({ where: { id: variantId }, data: { lowStockThreshold } });
  return { before: variant.lowStockThreshold, after: lowStockThreshold };
}
