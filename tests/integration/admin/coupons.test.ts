import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { db } from '@/lib/db';
import { adminSetCouponActive, adminUpsertCoupon } from '@/features/coupons/admin-actions';
import { listAdminCoupons } from '@/features/coupons/admin-queries';

const base = {
  code: 'welcome10',
  type: 'PERCENT' as const,
  valueBps: 1000,
  valueUsdCents: null,
  maxDiscountUsdCents: 5000,
  minSubtotalUsdCents: 2000,
  firstOrderOnly: true,
  perUserLimit: 1,
  globalLimit: 100,
  startsAt: null,
  endsAt: null,
  isActive: true,
  categoryIds: [],
  brandIds: [],
  productIds: [],
};

describe('coupon admin', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('normalises the code to uppercase and stores the constraint scopes', async () => {
    const category = await db.category.create({
      data: {
        slug: 'laptops',
        path: 'laptops',
        depth: 0,
        translations: {
          create: [
            { locale: 'en', name: 'Laptops' },
            { locale: 'so', name: 'Laptops' },
          ],
        },
      },
    });
    const created = await callAs('MANAGER', adminUpsertCoupon, { ...base, categoryIds: [category.id] });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const coupon = await db.coupon.findUniqueOrThrow({
      where: { id: created.data.id },
      include: { categories: true },
    });
    expect(coupon.code).toBe('WELCOME10');
    expect(coupon.categories.map((c) => c.id)).toEqual([category.id]);
  });

  it('validates the value for each type and the date window', async () => {
    const noValue = await callAs('MANAGER', adminUpsertCoupon, { ...base, code: 'BAD1', valueBps: null });
    expect(noValue.ok).toBe(false);
    if (!noValue.ok) expect(noValue.error.code).toBe('VALIDATION_ERROR');

    const fixedNeedsCents = await callAs('MANAGER', adminUpsertCoupon, {
      ...base,
      code: 'BAD2',
      type: 'FIXED',
      valueBps: null,
      valueUsdCents: null,
    });
    expect(fixedNeedsCents.ok).toBe(false);

    const badWindow = await callAs('MANAGER', adminUpsertCoupon, {
      ...base,
      code: 'BAD3',
      startsAt: '2026-10-01T00:00:00.000Z',
      endsAt: '2026-09-01T00:00:00.000Z',
    });
    expect(badWindow.ok).toBe(false);
  });

  it('is manager-only and toggling active is audited', async () => {
    expect((await callAs('STAFF', adminUpsertCoupon, base)).ok).toBe(false);
    const created = await callAs('MANAGER', adminUpsertCoupon, base);
    if (!created.ok) throw new Error('create failed');
    expect(
      (await callAs('MANAGER', adminSetCouponActive, { couponId: created.data.id, isActive: false })).ok,
    ).toBe(true);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: created.data.id } })).isActive).toBe(false);
    const log = await db.auditLog.findFirstOrThrow({
      where: { entityType: 'Coupon', entityId: created.data.id, action: 'STATUS_CHANGE' },
    });
    expect(log.after).toMatchObject({ to: 'INACTIVE' });
  });

  it('lists coupons with usage stats', async () => {
    const created = await callAs('MANAGER', adminUpsertCoupon, base);
    if (!created.ok) throw new Error('create failed');
    await db.coupon.update({ where: { id: created.data.id }, data: { redemptionCount: 7 } });
    const { items } = await listAdminCoupons({ page: 1 });
    expect(items[0]?.redemptionCount).toBe(7);
    expect(items[0]?.globalLimit).toBe(100);
  });
});
