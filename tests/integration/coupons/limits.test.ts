import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import {
  countUserRedemptions,
  findCouponByCode,
  releaseRedemption,
  reserveRedemption,
  validateCoupon,
} from '@/features/coupons/service';
import { createCoupon, createProduct, createUser } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

describe('coupon service', () => {
  beforeEach(truncateAll);

  it('findCouponByCode is case- and whitespace-insensitive and throws COUPON_NOT_FOUND', async () => {
    await createCoupon({ code: 'WELCOME10', type: 'PERCENT', valueBps: 1000 });
    const c = await findCouponByCode('  welcome10 ');
    expect(c.code).toBe('WELCOME10');
    await expect(findCouponByCode('NOPE')).rejects.toMatchObject({ code: 'COUPON_NOT_FOUND' });
  });

  it('validateCoupon reads firstOrderOnly from real orders (none yet → passes)', async () => {
    const user = await createUser({});
    await createCoupon({ code: 'FIRST', type: 'PERCENT', valueBps: 1000, firstOrderOnly: true });
    const product = await createProduct({ variants: [{ priceUsdCents: 50_000, stock: 5 }] });
    const lines = [
      {
        lineId: 'l1',
        productId: product.id,
        categoryId: product.categoryId,
        categoryPath: 'smartphones',
        brandId: product.brandId,
        lineTotalUsdCents: 50_000,
      },
    ];
    await expect(
      validateCoupon({ coupon: await findCouponByCode('FIRST'), lines, userId: user.id }),
    ).resolves.toMatchObject({
      code: 'FIRST',
    });
  });

  it('validateCoupon restricts eligibility to the constrained product', async () => {
    const a = await createProduct({ variants: [{ priceUsdCents: 10_000, stock: 5 }] });
    const b = await createProduct({ variants: [{ priceUsdCents: 20_000, stock: 5 }] });
    await db.coupon.create({
      data: { code: 'ONLYA', type: 'PERCENT', valueBps: 1000, products: { connect: { id: a.id } } },
    });
    const lines = [
      {
        lineId: 'la',
        productId: a.id,
        categoryId: a.categoryId,
        categoryPath: 'smartphones',
        brandId: a.brandId,
        lineTotalUsdCents: 10_000,
      },
      {
        lineId: 'lb',
        productId: b.id,
        categoryId: b.categoryId,
        categoryPath: 'smartphones',
        brandId: b.brandId,
        lineTotalUsdCents: 20_000,
      },
    ];
    const out = await validateCoupon({ coupon: await findCouponByCode('ONLYA'), lines, userId: null });
    expect(out.eligibleLineIds).toEqual(['la']);
  });

  it('countUserRedemptions counts only that user and coupon', async () => {
    const c = await createCoupon({ code: 'CNT', type: 'FIXED', valueUsdCents: 100 });
    const u = await createUser({});
    expect(await countUserRedemptions(c.id, u.id)).toBe(0);
  });

  it('reserveRedemption increments atomically and refuses past globalLimit', async () => {
    const c = await createCoupon({ code: 'LIM1', type: 'FIXED', valueUsdCents: 100, globalLimit: 1 });
    await db.$transaction((tx) => reserveRedemption(tx, c.id));
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).redemptionCount).toBe(1);
    await expect(db.$transaction((tx) => reserveRedemption(tx, c.id))).rejects.toMatchObject({
      code: 'COUPON_LIMIT_REACHED',
    });
  });

  it('two concurrent transactions on a globalLimit=1 coupon: exactly one succeeds', async () => {
    const c = await createCoupon({ code: 'RACE', type: 'FIXED', valueUsdCents: 100, globalLimit: 1 });
    const results = await Promise.allSettled([
      db.$transaction((tx) => reserveRedemption(tx, c.id)),
      db.$transaction((tx) => reserveRedemption(tx, c.id)),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(AppError);
    expect((rejected[0]!.reason as AppError).code).toBe('COUPON_LIMIT_REACHED');
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).redemptionCount).toBe(1);
  });

  it('an unlimited coupon accepts both concurrent reservations', async () => {
    const c = await createCoupon({ code: 'FREEFORALL', type: 'FIXED', valueUsdCents: 100 });
    await Promise.all([
      db.$transaction((tx) => reserveRedemption(tx, c.id)),
      db.$transaction((tx) => reserveRedemption(tx, c.id)),
    ]);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).redemptionCount).toBe(2);
  });

  it('releaseRedemption decrements and never goes below zero', async () => {
    const c = await createCoupon({ code: 'REL', type: 'FIXED', valueUsdCents: 100, globalLimit: 5 });
    await db.$transaction((tx) => reserveRedemption(tx, c.id));
    await db.$transaction((tx) => releaseRedemption(tx, c.id));
    await db.$transaction((tx) => releaseRedemption(tx, c.id));
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).redemptionCount).toBe(0);
  });
});
