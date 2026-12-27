import { describe, it, expect } from 'vitest';
import { eligibleLineIds, validateCouponRules } from '@/features/coupons/rules';
import type { CouponLike, CouponLineInput, CouponRuleInput } from '@/features/coupons/rules';
import { AppError } from '@/lib/errors';

const NOW = new Date('2026-09-10T12:00:00Z');

function coupon(over: Partial<CouponLike> = {}): CouponLike {
  return {
    id: 'cp1',
    code: 'WELCOME10',
    type: 'PERCENT',
    valueBps: 1000,
    valueUsdCents: null,
    maxDiscountUsdCents: 5000,
    minSubtotalUsdCents: 0,
    firstOrderOnly: false,
    perUserLimit: null,
    globalLimit: null,
    redemptionCount: 0,
    startsAt: null,
    endsAt: null,
    isActive: true,
    categoryIds: [],
    brandIds: [],
    productIds: [],
    ...over,
  };
}

function ln(over: Partial<CouponLineInput> = {}): CouponLineInput {
  return {
    lineId: 'l1',
    productId: 'p1',
    categoryId: 'c-phones',
    categoryPath: 'smartphones',
    brandId: 'b-samsung',
    lineTotalUsdCents: 100_000,
    ...over,
  };
}

function input(over: Partial<CouponRuleInput> = {}): CouponRuleInput {
  return {
    coupon: coupon(),
    lines: [ln()],
    userId: 'u1',
    userOrderCount: 0,
    userRedemptionCount: 0,
    now: NOW,
    ...over,
  };
}

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? e.code : `NOT_APP_ERROR:${String(e)}`;
  }
  return 'NO_ERROR';
}

describe('eligibleLineIds', () => {
  it('is ALL when the coupon has no constraints', () => {
    expect(eligibleLineIds(coupon(), [ln()])).toBe('ALL');
  });

  it('matches by product id', () => {
    const lines = [ln({ lineId: 'a', productId: 'p1' }), ln({ lineId: 'b', productId: 'p2' })];
    expect(eligibleLineIds(coupon({ productIds: ['p2'] }), lines)).toEqual(['b']);
  });

  it('matches by brand id and ignores lines with no brand', () => {
    const lines = [ln({ lineId: 'a', brandId: 'b-samsung' }), ln({ lineId: 'b', brandId: null })];
    expect(eligibleLineIds(coupon({ brandIds: ['b-samsung'] }), lines)).toEqual(['a']);
  });

  it('matches by the line category id', () => {
    const lines = [
      ln({ lineId: 'a', categoryId: 'c-gaming', categoryPath: 'laptops/gaming-laptops' }),
      ln({ lineId: 'b', categoryId: 'c-phones', categoryPath: 'smartphones' }),
    ];
    expect(eligibleLineIds(coupon({ categoryIds: ['c-gaming'] }), lines)).toEqual(['a']);
    expect(eligibleLineIds(coupon({ categoryIds: ['c-laptops'] }), lines)).toEqual([]);
  });

  it('unions the three constraint kinds (OR, not AND)', () => {
    const lines = [
      ln({ lineId: 'a', productId: 'p1', brandId: 'b-hp', categoryId: 'c-x' }),
      ln({ lineId: 'b', productId: 'p2', brandId: 'b-dell', categoryId: 'c-y' }),
      ln({ lineId: 'c', productId: 'p3', brandId: 'b-acer', categoryId: 'c-z' }),
    ];
    expect(eligibleLineIds(coupon({ productIds: ['p1'], brandIds: ['b-dell'] }), lines)).toEqual(['a', 'b']);
  });
});

describe('validateCouponRules — error matrix', () => {
  it('accepts a valid coupon and returns the pricing input', () => {
    const out = validateCouponRules(input());
    expect(out).toEqual({
      code: 'WELCOME10',
      type: 'PERCENT',
      valueBps: 1000,
      valueUsdCents: null,
      maxDiscountUsdCents: 5000,
      eligibleLineIds: 'ALL',
    });
  });

  it('COUPON_INACTIVE when isActive is false', () => {
    expect(code(() => validateCouponRules(input({ coupon: coupon({ isActive: false }) })))).toBe(
      'COUPON_INACTIVE',
    );
  });

  it('COUPON_NOT_STARTED before startsAt', () => {
    expect(
      code(() =>
        validateCouponRules(input({ coupon: coupon({ startsAt: new Date('2026-09-11T00:00:00Z') }) })),
      ),
    ).toBe('COUPON_NOT_STARTED');
  });

  it('COUPON_EXPIRED at or after endsAt', () => {
    expect(code(() => validateCouponRules(input({ coupon: coupon({ endsAt: NOW }) })))).toBe(
      'COUPON_EXPIRED',
    );
    expect(
      code(() => validateCouponRules(input({ coupon: coupon({ endsAt: new Date(NOW.getTime() + 1) }) }))),
    ).toBe('NO_ERROR');
  });

  it('window boundary: startsAt exactly now is valid', () => {
    expect(code(() => validateCouponRules(input({ coupon: coupon({ startsAt: NOW }) })))).toBe('NO_ERROR');
  });

  it('COUPON_LIMIT_REACHED when redemptionCount has reached globalLimit', () => {
    expect(
      code(() => validateCouponRules(input({ coupon: coupon({ globalLimit: 5, redemptionCount: 5 }) }))),
    ).toBe('COUPON_LIMIT_REACHED');
    expect(
      code(() => validateCouponRules(input({ coupon: coupon({ globalLimit: 5, redemptionCount: 4 }) }))),
    ).toBe('NO_ERROR');
  });

  it('COUPON_REQUIRES_LOGIN for a guest when the coupon is per-user limited or first-order-only', () => {
    expect(
      code(() => validateCouponRules(input({ userId: null, coupon: coupon({ firstOrderOnly: true }) }))),
    ).toBe('COUPON_REQUIRES_LOGIN');
    expect(
      code(() => validateCouponRules(input({ userId: null, coupon: coupon({ perUserLimit: 1 }) }))),
    ).toBe('COUPON_REQUIRES_LOGIN');
    expect(code(() => validateCouponRules(input({ userId: null })))).toBe('NO_ERROR');
  });

  it('COUPON_FIRST_ORDER_ONLY when the user already has orders', () => {
    expect(
      code(() => validateCouponRules(input({ coupon: coupon({ firstOrderOnly: true }), userOrderCount: 1 }))),
    ).toBe('COUPON_FIRST_ORDER_ONLY');
    expect(
      code(() => validateCouponRules(input({ coupon: coupon({ firstOrderOnly: true }), userOrderCount: 0 }))),
    ).toBe('NO_ERROR');
  });

  it('COUPON_USER_LIMIT when the user reached perUserLimit', () => {
    expect(
      code(() => validateCouponRules(input({ coupon: coupon({ perUserLimit: 2 }), userRedemptionCount: 2 }))),
    ).toBe('COUPON_USER_LIMIT');
    expect(
      code(() => validateCouponRules(input({ coupon: coupon({ perUserLimit: 2 }), userRedemptionCount: 1 }))),
    ).toBe('NO_ERROR');
  });

  it('COUPON_NOT_APPLICABLE when no line matches the constraints', () => {
    expect(code(() => validateCouponRules(input({ coupon: coupon({ productIds: ['other'] }) })))).toBe(
      'COUPON_NOT_APPLICABLE',
    );
  });

  it('COUPON_NOT_APPLICABLE for an empty cart', () => {
    expect(code(() => validateCouponRules(input({ lines: [] })))).toBe('COUPON_NOT_APPLICABLE');
  });

  it('COUPON_MIN_SUBTOTAL is measured on the whole cart subtotal, not the eligible subtotal', () => {
    const lines = [
      ln({ lineId: 'a', productId: 'p1', lineTotalUsdCents: 3000 }),
      ln({ lineId: 'b', productId: 'p2', lineTotalUsdCents: 9000 }),
    ];
    // whole cart 12000 >= 10000 → passes even though only p1 (3000) is eligible
    expect(
      code(() =>
        validateCouponRules(
          input({ lines, coupon: coupon({ minSubtotalUsdCents: 10_000, productIds: ['p1'] }) }),
        ),
      ),
    ).toBe('NO_ERROR');
    expect(
      code(() => validateCouponRules(input({ lines, coupon: coupon({ minSubtotalUsdCents: 20_000 }) }))),
    ).toBe('COUPON_MIN_SUBTOTAL');
  });

  it('meta on COUPON_MIN_SUBTOTAL carries the required amount for the UI message', () => {
    try {
      validateCouponRules(input({ coupon: coupon({ minSubtotalUsdCents: 200_000 }) }));
      throw new Error('expected throw');
    } catch (e) {
      expect(e).toBeInstanceOf(AppError);
      expect((e as AppError).meta).toEqual({ minSubtotalUsdCents: 200_000, code: 'WELCOME10' });
    }
  });

  it('returns restricted eligibleLineIds for a constrained coupon', () => {
    const lines = [ln({ lineId: 'a', productId: 'p1' }), ln({ lineId: 'b', productId: 'p2' })];
    expect(
      validateCouponRules(input({ lines, coupon: coupon({ productIds: ['p2'] }) })).eligibleLineIds,
    ).toEqual(['b']);
  });

  it('FREE_SHIPPING coupons validate with null values', () => {
    const out = validateCouponRules(
      input({ coupon: coupon({ type: 'FREE_SHIPPING', valueBps: null, maxDiscountUsdCents: null }) }),
    );
    expect(out.type).toBe('FREE_SHIPPING');
    expect(out.valueBps).toBeNull();
  });
});
