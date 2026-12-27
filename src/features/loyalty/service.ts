import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import type { LoyaltySummaryDTO, LoyaltyTxDTO } from './dto';

export async function getBalance(userId: string, now = new Date()): Promise<number> {
  const [earn, other] = await Promise.all([
    db.loyaltyTransaction.aggregate({
      _sum: { points: true },
      where: { userId, type: 'EARN', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    }),
    db.loyaltyTransaction.aggregate({
      _sum: { points: true },
      where: { userId, type: { not: 'EARN' } },
    }),
  ]);
  return (earn._sum.points ?? 0) + (other._sum.points ?? 0);
}

export async function getLoyaltySettings(): Promise<{ redeemPointsPerUsd: number; maxRedeemBps: number }> {
  const rows = await db.setting.findMany({
    where: { key: { in: ['loyalty.redeemPointsPerUsd', 'loyalty.maxRedeemBps'] } },
  });
  const get = (k: string, d: number) => {
    const v = rows.find((r) => r.key === k)?.value;
    return typeof v === 'number' ? v : d;
  };
  return {
    redeemPointsPerUsd: get('loyalty.redeemPointsPerUsd', 100),
    maxRedeemBps: get('loyalty.maxRedeemBps', 5000),
  };
}

/** 100 points = USD 1 ⇒ 1 point = 1 USD cent, so the cap in points equals the cap in cents. */
export function maxRedeemablePoints(input: {
  balance: number;
  subtotalAfterCouponUsdCents: number;
  maxRedeemBps: number;
}): number {
  const capCents = Math.floor((input.subtotalAfterCouponUsdCents * input.maxRedeemBps) / 10_000);
  return Math.max(0, Math.min(input.balance, capCents));
}

export const POINT_EXPIRY_MONTHS = 12;
const EXPIRING_SOON_DAYS = 60;

async function earnPointsPerUsd(): Promise<number> {
  const row = await db.setting.findUnique({ where: { key: 'loyalty.earnPointsPerUsd' } });
  return typeof row?.value === 'number' ? row.value : 1;
}

function addMonths(d: Date, months: number): Date {
  const out = new Date(d);
  out.setMonth(out.getMonth() + months);
  return out;
}

/**
 * Credits loyalty for a delivered order. Earning base is the cash the customer actually paid:
 * totalUsdCents minus the part funded by redeemed points (A8: "1 point per USD 1 paid").
 * Idempotent on (orderId, type=EARN).
 */
export async function earnForOrder(orderId: string, tx: Prisma.TransactionClient = db): Promise<number> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { id: true, userId: true, totalUsdCents: true },
  });
  if (!order?.userId) return 0;
  const existing = await tx.loyaltyTransaction.findFirst({
    where: { orderId, type: 'EARN' },
    select: { points: true },
  });
  if (existing) return existing.points;

  const perUsd = await earnPointsPerUsd();
  // pricing/engine.ts's totalUsdCents is already net of the loyalty discount (afterLoyalty +
  // shipping), unlike what the plan assumed — no further subtraction needed here.
  const points = Math.floor((order.totalUsdCents / 100) * perUsd);
  if (points <= 0) return 0;

  const now = new Date();
  await tx.loyaltyTransaction.create({
    data: {
      userId: order.userId,
      orderId,
      type: 'EARN',
      points,
      expiresAt: addMonths(now, POINT_EXPIRY_MONTHS),
    },
  });
  await tx.order.update({ where: { id: orderId }, data: { loyaltyPointsEarned: points } });
  return points;
}

/**
 * Reverses every loyalty movement caused by an order (called from transition() on CANCELLED/REFUNDED).
 * Writes one REVERSAL row per reversed row so the ledger stays auditable. Idempotent.
 */
export async function reverseForOrder(orderId: string, tx: Prisma.TransactionClient): Promise<void> {
  const already = await tx.loyaltyTransaction.findFirst({
    where: { orderId, type: 'REVERSAL' },
    select: { id: true },
  });
  if (already) return;
  const rows = await tx.loyaltyTransaction.findMany({ where: { orderId, type: { in: ['EARN', 'REDEEM'] } } });
  if (rows.length === 0) return;
  await tx.loyaltyTransaction.createMany({
    data: rows.map((r) => ({
      userId: r.userId,
      orderId,
      type: 'REVERSAL' as const,
      points: -r.points,
      note: `Reversal of ${r.type} for order`,
    })),
  });
  await tx.order.update({ where: { id: orderId }, data: { loyaltyPointsEarned: 0 } });
}

/**
 * Writes a zero-point EXPIRE marker per user whose EARN rows lapsed since the last run.
 * getBalance() already excludes expired EARN rows, so the marker exists for the ledger, not the
 * maths — it also makes the job idempotent (an EARN row id is only ever counted once, tracked via
 * the pipe-delimited id list in the EXPIRE row's note).
 */
export async function expirePoints(now = new Date()): Promise<{ users: number; points: number }> {
  const lapsed = await db.loyaltyTransaction.findMany({
    where: { type: 'EARN', expiresAt: { lt: now } },
    select: { id: true, userId: true, points: true, expiresAt: true },
  });
  if (lapsed.length === 0) return { users: 0, points: 0 };

  const marked = new Set(
    (await db.loyaltyTransaction.findMany({ where: { type: 'EXPIRE' }, select: { note: true } })).flatMap(
      (r) => (r.note ?? '').split('|'),
    ),
  );
  const byUser = new Map<string, { points: number; ids: string[] }>();
  for (const row of lapsed) {
    if (marked.has(row.id)) continue;
    const entry = byUser.get(row.userId) ?? { points: 0, ids: [] };
    entry.points += row.points;
    entry.ids.push(row.id);
    byUser.set(row.userId, entry);
  }
  if (byUser.size === 0) return { users: 0, points: 0 };

  let total = 0;
  await db.$transaction(
    [...byUser].map(([userId, entry]) => {
      total += entry.points;
      return db.loyaltyTransaction.create({
        data: {
          userId,
          type: 'EXPIRE',
          points: 0,
          note: `${entry.points} points expired|${entry.ids.join('|')}`,
        },
      });
    }),
  );
  return { users: byUser.size, points: total };
}

export async function getLoyaltySummary(userId: string, now = new Date()): Promise<LoyaltySummaryDTO> {
  const [balance, rows] = await Promise.all([
    getBalance(userId, now),
    db.loyaltyTransaction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { order: { select: { orderNumber: true } } },
    }),
  ]);
  const soonCutoff = new Date(now.getTime() + EXPIRING_SOON_DAYS * 86_400_000);
  const expiringSoon = rows
    .flatMap((r) => {
      if (r.type !== 'EARN' || r.expiresAt === null || r.expiresAt <= now || r.expiresAt > soonCutoff)
        return [];
      return [{ points: r.points, at: r.expiresAt.toISOString() }];
    })
    .sort((a, b) => a.at.localeCompare(b.at));
  const ledger: LoyaltyTxDTO[] = rows.map((r) => ({
    id: r.id,
    type: r.type,
    points: r.points,
    orderNumber: r.order?.orderNumber ?? null,
    note: r.note,
    expiresAt: r.expiresAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
  return { balance, expiringSoon, ledger };
}
