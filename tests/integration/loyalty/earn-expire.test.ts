import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createUser } from '../../fixtures/factories';
import {
  earnForOrder,
  expirePoints,
  getBalance,
  getLoyaltySummary,
  reverseForOrder,
} from '@/features/loyalty';

describe('earnForOrder', () => {
  beforeEach(truncateAll);

  it('credits 1 point per USD paid (earnPointsPerUsd setting) with a 12-month expiry', async () => {
    const user = await createUser();
    const order = await createOrder({ status: 'DELIVERED', userId: user.id, totalUsdCents: 129_900 });
    const points = await earnForOrder(order.id);
    expect(points).toBe(1299);
    const tx = await db.loyaltyTransaction.findFirstOrThrow({ where: { orderId: order.id, type: 'EARN' } });
    expect(tx.points).toBe(1299);
    const months =
      (tx.expiresAt!.getFullYear() - tx.createdAt.getFullYear()) * 12 +
      (tx.expiresAt!.getMonth() - tx.createdAt.getMonth());
    expect(months).toBe(12);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).loyaltyPointsEarned).toBe(1299);
  });

  it('excludes the loyalty-funded part of the total from earning', async () => {
    const user = await createUser();
    const order = await createOrder({
      status: 'DELIVERED',
      userId: user.id,
      totalUsdCents: 9_000,
      loyaltyDiscountUsdCents: 1_000,
    });
    expect(await earnForOrder(order.id)).toBe(90);
  });

  it('is idempotent', async () => {
    const user = await createUser();
    const order = await createOrder({ status: 'DELIVERED', userId: user.id, totalUsdCents: 5_000 });
    await earnForOrder(order.id);
    await earnForOrder(order.id);
    expect(await db.loyaltyTransaction.count({ where: { orderId: order.id, type: 'EARN' } })).toBe(1);
    expect(await getBalance(user.id)).toBe(50);
  });

  it('credits nothing for a guest order', async () => {
    const order = await createOrder({ status: 'DELIVERED', userId: null, totalUsdCents: 5_000 });
    expect(await earnForOrder(order.id)).toBe(0);
    expect(await db.loyaltyTransaction.count()).toBe(0);
  });
});

describe('reverseForOrder', () => {
  beforeEach(truncateAll);

  it('writes REVERSAL rows that cancel both the redemption and the earning', async () => {
    const user = await createUser();
    const order = await createOrder({
      status: 'DELIVERED',
      userId: user.id,
      totalUsdCents: 5_000,
      loyaltyPointsRedeemed: 200,
    });
    await db.loyaltyTransaction.create({
      data: { userId: user.id, orderId: order.id, type: 'REDEEM', points: -200 },
    });
    await earnForOrder(order.id);
    expect(await getBalance(user.id)).toBe(-150);
    await db.$transaction((tx) => reverseForOrder(order.id, tx));
    expect(await getBalance(user.id)).toBe(0);
    const reversals = await db.loyaltyTransaction.findMany({
      where: { orderId: order.id, type: 'REVERSAL' },
    });
    expect(reversals.map((r) => r.points).sort((a, b) => a - b)).toEqual([-50, 200]);
  });

  it('is idempotent', async () => {
    const user = await createUser();
    const order = await createOrder({ status: 'CANCELLED', userId: user.id, loyaltyPointsRedeemed: 100 });
    await db.loyaltyTransaction.create({
      data: { userId: user.id, orderId: order.id, type: 'REDEEM', points: -100 },
    });
    await db.$transaction((tx) => reverseForOrder(order.id, tx));
    await db.$transaction((tx) => reverseForOrder(order.id, tx));
    expect(await db.loyaltyTransaction.count({ where: { orderId: order.id, type: 'REVERSAL' } })).toBe(1);
  });
});

describe('expirePoints', () => {
  beforeEach(truncateAll);

  it('writes one EXPIRE row per user for the points that lapsed and leaves the balance at 0', async () => {
    const user = await createUser();
    await db.loyaltyTransaction.createMany({
      data: [
        { userId: user.id, type: 'EARN', points: 300, expiresAt: new Date(Date.now() - 60_000) },
        { userId: user.id, type: 'EARN', points: 100, expiresAt: new Date(Date.now() + 86_400_000) },
      ],
    });
    const res = await expirePoints();
    expect(res).toEqual({ users: 1, points: 300 });
    const expire = await db.loyaltyTransaction.findFirstOrThrow({ where: { type: 'EXPIRE' } });
    expect(expire.points).toBe(0);
    expect(expire.note).toContain('300');
    expect(await getBalance(user.id)).toBe(100);
  });

  it('does not write a second EXPIRE row for the same lapsed points', async () => {
    const user = await createUser();
    await db.loyaltyTransaction.create({
      data: { userId: user.id, type: 'EARN', points: 300, expiresAt: new Date(Date.now() - 60_000) },
    });
    await expirePoints();
    expect(await expirePoints()).toEqual({ users: 0, points: 0 });
    expect(await db.loyaltyTransaction.count({ where: { type: 'EXPIRE' } })).toBe(1);
  });
});

describe('getLoyaltySummary', () => {
  beforeEach(truncateAll);

  it('returns the balance, the points expiring in the next 60 days and the ledger newest first', async () => {
    const user = await createUser();
    const order = await createOrder({ status: 'DELIVERED', userId: user.id, totalUsdCents: 10_000 });
    const soon = new Date(Date.now() + 10 * 86_400_000);
    await db.loyaltyTransaction.create({
      data: { userId: user.id, orderId: order.id, type: 'EARN', points: 100, expiresAt: soon },
    });
    await db.loyaltyTransaction.create({
      data: { userId: user.id, type: 'ADJUST', points: 25, note: 'goodwill' },
    });
    const s = await getLoyaltySummary(user.id);
    expect(s.balance).toBe(125);
    expect(s.expiringSoon).toEqual([{ points: 100, at: soon.toISOString() }]);
    expect(s.ledger).toHaveLength(2);
    expect(s.ledger[0]!.type).toBe('ADJUST');
    expect(s.ledger[1]!.orderNumber).toBe(order.orderNumber);
  });
});
