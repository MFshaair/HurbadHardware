import { db } from '@/lib/db';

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
