import { Prisma } from '@prisma/client';
import { db, type Tx } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';

export interface ReserveLine {
  variantId: string;
  quantity: number;
}
export interface InsufficientLine {
  variantId: string;
  requested: number;
  available: number;
}

const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

export async function getReservationMinutes(): Promise<number> {
  const s = await db.setting.findUnique({ where: { key: 'cart.reservationMinutes' } });
  return typeof s?.value === 'number' ? s.value : 15;
}

/** Locks the InventoryLevel row and returns onHand (0 when no row). Must run inside tx. */
async function lockLevel(tx: Tx, variantId: string, warehouseId: string): Promise<number> {
  const rows = await tx.$queryRaw<{ onHand: number }[]>(
    Prisma.sql`SELECT "onHand" FROM "InventoryLevel" WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId} FOR UPDATE`,
  );
  return rows[0]?.onHand ?? 0;
}

async function activeReserved(
  tx: Tx,
  variantId: string,
  warehouseId: string,
  now: Date,
  excludeOrderId?: string,
): Promise<number> {
  const agg = await tx.stockReservation.aggregate({
    _sum: { quantity: true },
    where: {
      variantId,
      warehouseId,
      status: 'ACTIVE',
      expiresAt: { gt: now },
      ...(excludeOrderId ? { NOT: { orderId: excludeOrderId } } : {}),
    },
  });
  return agg._sum.quantity ?? 0;
}

export async function reserveForOrder(
  tx: Tx,
  input: {
    orderId: string;
    cartId: string | null;
    warehouseId: string;
    lines: ReserveLine[];
    minutes: number;
    now?: Date;
  },
): Promise<void> {
  const now = input.now ?? new Date();
  const insufficient: InsufficientLine[] = [];
  // Lock in a deterministic order to avoid deadlocks between concurrent orders.
  const lines = [...input.lines].sort((a, b) => a.variantId.localeCompare(b.variantId));
  for (const line of lines) {
    const onHand = await lockLevel(tx, line.variantId, input.warehouseId);
    const reserved = await activeReserved(tx, line.variantId, input.warehouseId, now, input.orderId);
    const available = onHand - reserved;
    if (available < line.quantity) {
      insufficient.push({
        variantId: line.variantId,
        requested: line.quantity,
        available: Math.max(0, available),
      });
    }
  }
  if (insufficient.length > 0)
    throw new AppError('STOCK_INSUFFICIENT', 'Insufficient stock', { lines: insufficient }, 409);
  await tx.stockReservation.createMany({
    data: lines.map((l) => ({
      variantId: l.variantId,
      warehouseId: input.warehouseId,
      quantity: l.quantity,
      status: 'ACTIVE',
      cartId: input.cartId,
      orderId: input.orderId,
      expiresAt: addMinutes(now, input.minutes),
    })),
  });
}

export async function extendReservations(
  tx: Tx,
  orderId: string,
  minutes: number,
  now = new Date(),
): Promise<number> {
  const r = await tx.stockReservation.updateMany({
    where: { orderId, status: 'ACTIVE' },
    data: { expiresAt: addMinutes(now, minutes) },
  });
  return r.count;
}

/** Re-creates ACTIVE reservations for EXPIRED ones on a retry. Throws STOCK_INSUFFICIENT. */
export async function reReserveExpired(
  tx: Tx,
  order: { id: string; warehouseId: string },
  minutes: number,
  now = new Date(),
): Promise<void> {
  const expired = await tx.stockReservation.findMany({ where: { orderId: order.id, status: 'EXPIRED' } });
  if (expired.length === 0) return;
  await reserveForOrder(tx, {
    orderId: order.id,
    cartId: expired[0]?.cartId ?? null,
    warehouseId: order.warehouseId,
    minutes,
    now,
    lines: expired.map((r) => ({ variantId: r.variantId, quantity: r.quantity })),
  });
  await tx.stockReservation.deleteMany({ where: { id: { in: expired.map((r) => r.id) } } });
}

export async function commitReservations(
  tx: Tx,
  order: { id: string; orderNumber: string; warehouseId: string },
  actorId: string | null,
): Promise<void> {
  const reservations = await tx.stockReservation.findMany({
    where: { orderId: order.id, status: { in: ['ACTIVE', 'EXPIRED'] } },
  });
  for (const r of reservations) {
    const onHand = await lockLevel(tx, r.variantId, r.warehouseId);
    if (onHand < r.quantity) {
      // Payment succeeded after the reservation expired and stock was sold elsewhere. Never fail a paid order:
      // clip at 0 (CHECK onHand >= 0) and flag for staff.
      logger.error('OVERSOLD on commit', {
        orderId: order.id,
        variantId: r.variantId,
        onHand,
        quantity: r.quantity,
      });
      await tx.order.update({
        where: { id: order.id },
        data: { internalNotes: `OVERSOLD variant ${r.variantId}: needed ${r.quantity}, onHand ${onHand}` },
      });
    }
    await tx.inventoryLevel.upsert({
      where: { variantId_warehouseId: { variantId: r.variantId, warehouseId: r.warehouseId } },
      create: { variantId: r.variantId, warehouseId: r.warehouseId, onHand: 0 },
      update: { onHand: Math.max(0, onHand - r.quantity) },
    });
    await tx.stockMovement.create({
      data: {
        variantId: r.variantId,
        warehouseId: r.warehouseId,
        type: 'SALE',
        quantity: -r.quantity,
        reference: order.orderNumber,
        actorId,
      },
    });
    await tx.stockReservation.update({ where: { id: r.id }, data: { status: 'COMMITTED' } });
  }
}

export async function releaseReservations(
  tx: Tx,
  order: { id: string; orderNumber: string; warehouseId: string },
  actorId: string | null,
  restockCommitted: boolean,
): Promise<void> {
  const reservations = await tx.stockReservation.findMany({
    where: { orderId: order.id, status: { in: ['ACTIVE', 'EXPIRED', 'COMMITTED'] } },
  });
  for (const r of reservations) {
    if (r.status === 'COMMITTED' && restockCommitted) {
      const onHand = await lockLevel(tx, r.variantId, r.warehouseId);
      await tx.inventoryLevel.update({
        where: { variantId_warehouseId: { variantId: r.variantId, warehouseId: r.warehouseId } },
        data: { onHand: onHand + r.quantity },
      });
      await tx.stockMovement.create({
        data: {
          variantId: r.variantId,
          warehouseId: r.warehouseId,
          type: 'RETURN',
          quantity: r.quantity,
          reference: order.orderNumber,
          reason: 'ORDER_CANCELLED',
          actorId,
        },
      });
    }
    await tx.stockReservation.update({ where: { id: r.id }, data: { status: 'RELEASED' } });
  }
}

/**
 * Cron body (registered with Inngest as `inventory/expire-reservations` in Phase 4).
 * Only flips reservations. Cancelling PENDING_PAYMENT orders older than 24 h is
 * `orders/service.ts cancelStalePendingOrders()` (Task 6); the Phase 4 cron calls both.
 */
export async function expireReservations(now = new Date()): Promise<{ expired: number }> {
  const res = await db.stockReservation.updateMany({
    where: { status: 'ACTIVE', expiresAt: { lt: now } },
    data: { status: 'EXPIRED' },
  });
  return { expired: res.count };
}
