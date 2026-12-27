import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createUser } from '../../fixtures/factories';
import { getBalance, maxRedeemablePoints } from '@/features/loyalty';

describe('loyalty getBalance', () => {
  beforeEach(truncateAll);

  it('sums non-expired EARN plus every other type', async () => {
    const u = await createUser();
    const past = new Date(Date.now() - 1000);
    const future = new Date(Date.now() + 86_400_000);
    await db.loyaltyTransaction.createMany({
      data: [
        { userId: u.id, type: 'EARN', points: 500, expiresAt: future },
        { userId: u.id, type: 'EARN', points: 300, expiresAt: past }, // expired, ignored
        { userId: u.id, type: 'REDEEM', points: -100 },
        { userId: u.id, type: 'ADJUST', points: 50 },
        { userId: u.id, type: 'REVERSAL', points: 100 },
      ],
    });
    expect(await getBalance(u.id)).toBe(550);
  });

  it('returns 0 for a user with no ledger', async () => {
    const u = await createUser();
    expect(await getBalance(u.id)).toBe(0);
  });
});

describe('maxRedeemablePoints', () => {
  it('caps at maxRedeemBps of subtotal-after-coupon (1 point = 1 USD cent at 100 pts/USD)', () => {
    expect(
      maxRedeemablePoints({ balance: 10_000, subtotalAfterCouponUsdCents: 5_000, maxRedeemBps: 5000 }),
    ).toBe(2_500);
    expect(
      maxRedeemablePoints({ balance: 1_000, subtotalAfterCouponUsdCents: 5_000, maxRedeemBps: 5000 }),
    ).toBe(1_000);
    expect(maxRedeemablePoints({ balance: 0, subtotalAfterCouponUsdCents: 5_000, maxRedeemBps: 5000 })).toBe(
      0,
    );
  });
});
