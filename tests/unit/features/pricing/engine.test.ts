import { describe, it, expect } from 'vitest';
import { computeCartTotals } from '@/features/pricing/engine';
import type { ComputeCartTotalsInput, PricingLineInput } from '@/features/pricing/types';

const NOW = new Date('2026-09-10T12:00:00Z');

export function line(over: Partial<PricingLineInput> = {}): PricingLineInput {
  return {
    lineId: 'l1',
    variantId: 'v1',
    productId: 'p1',
    categoryId: 'c1',
    categoryPath: 'smartphones',
    brandId: 'b1',
    quantity: 1,
    priceUsdCents: 100_000,
    compareAtUsdCents: null,
    ...over,
  };
}

export function base(over: Partial<ComputeCartTotalsInput> = {}): ComputeCartTotalsInput {
  return {
    lines: [line()],
    promotions: [],
    coupon: null,
    loyalty: { pointsToRedeem: 0, redeemPointsPerUsd: 100, maxRedeemBps: 5000 },
    shipping: { fulfilmentType: 'PICKUP' },
    vatBps: 0,
    currency: { code: 'USD', rate: '1' },
    now: NOW,
    ...over,
  };
}

describe('computeCartTotals — lines and promotions', () => {
  it('prices a single line with no discounts', () => {
    const t = computeCartTotals(base());
    expect(t.subtotalUsdCents).toBe(100_000);
    expect(t.discountUsdCents).toBe(0);
    expect(t.loyaltyDiscountUsdCents).toBe(0);
    expect(t.shippingUsdCents).toBe(0);
    expect(t.taxUsdCents).toBe(0);
    expect(t.totalUsdCents).toBe(100_000);
    expect(t.totalMinor).toBe(100_000);
    expect(t.lines[0]?.lineTotalUsdCents).toBe(100_000);
    expect(t.couponApplied).toBe(false);
  });

  it('multiplies unit by quantity as integers', () => {
    const t = computeCartTotals(base({ lines: [line({ quantity: 3, priceUsdCents: 33_333 })] }));
    expect(t.subtotalUsdCents).toBe(99_999);
  });

  it('returns zero totals for an empty cart', () => {
    const t = computeCartTotals(base({ lines: [] }));
    expect(t.subtotalUsdCents).toBe(0);
    expect(t.totalUsdCents).toBe(0);
    expect(t.totalMinor).toBe(0);
  });

  it('uses the promotion price inside the window and records compareAt', () => {
    const t = computeCartTotals(
      base({
        promotions: [
          {
            productId: 'p1',
            variantId: null,
            promotionPriceUsdCents: 80_000,
            startsAt: new Date('2026-09-01T00:00:00Z'),
            endsAt: new Date('2026-09-30T00:00:00Z'),
            status: 'ACTIVE',
            badgeText: 'Flash Sale',
          },
        ],
      }),
    );
    expect(t.lines[0]?.unitUsdCents).toBe(80_000);
    expect(t.lines[0]?.compareAtUsdCents).toBe(100_000);
    expect(t.lines[0]?.promotion?.badge).toBe('Flash Sale');
    expect(t.subtotalUsdCents).toBe(80_000);
  });

  it('promotion window is startsAt <= now < endsAt (inclusive start, exclusive end)', () => {
    const promo = {
      productId: 'p1',
      variantId: null,
      promotionPriceUsdCents: 80_000,
      status: 'ACTIVE' as const,
      badgeText: null,
    };
    const atStart = computeCartTotals(
      base({ promotions: [{ ...promo, startsAt: NOW, endsAt: new Date(NOW.getTime() + 1000) }] }),
    );
    expect(atStart.lines[0]?.unitUsdCents).toBe(80_000);
    const atEnd = computeCartTotals(
      base({ promotions: [{ ...promo, startsAt: new Date(NOW.getTime() - 1000), endsAt: NOW }] }),
    );
    expect(atEnd.lines[0]?.unitUsdCents).toBe(100_000);
    const before = computeCartTotals(
      base({
        promotions: [
          { ...promo, startsAt: new Date(NOW.getTime() + 1), endsAt: new Date(NOW.getTime() + 1000) },
        ],
      }),
    );
    expect(before.lines[0]?.unitUsdCents).toBe(100_000);
  });

  it('ignores DISABLED promotions and promotions for other products', () => {
    const t = computeCartTotals(
      base({
        promotions: [
          {
            productId: 'p1',
            variantId: null,
            promotionPriceUsdCents: 1,
            startsAt: new Date(0),
            endsAt: new Date('2099-01-01'),
            status: 'DISABLED',
            badgeText: null,
          },
          {
            productId: 'p2',
            variantId: null,
            promotionPriceUsdCents: 1,
            startsAt: new Date(0),
            endsAt: new Date('2099-01-01'),
            status: 'ACTIVE',
            badgeText: null,
          },
        ],
      }),
    );
    expect(t.lines[0]?.unitUsdCents).toBe(100_000);
  });

  it('keeps the variant compareAt when there is no promotion', () => {
    const t = computeCartTotals(base({ lines: [line({ compareAtUsdCents: 120_000 })] }));
    expect(t.lines[0]?.compareAtUsdCents).toBe(120_000);
  });
});

describe('computeCartTotals — coupon discount', () => {
  it('PERCENT coupon applies to the whole cart when eligibleLineIds is ALL', () => {
    const t = computeCartTotals(
      base({
        coupon: {
          code: 'WELCOME10',
          type: 'PERCENT',
          valueBps: 1000,
          valueUsdCents: null,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
      }),
    );
    expect(t.discountUsdCents).toBe(10_000);
    expect(t.totalUsdCents).toBe(90_000);
    expect(t.couponApplied).toBe(true);
  });

  it('PERCENT coupon is capped at maxDiscountUsdCents', () => {
    const t = computeCartTotals(
      base({
        coupon: {
          code: 'WELCOME10',
          type: 'PERCENT',
          valueBps: 1000,
          valueUsdCents: null,
          maxDiscountUsdCents: 5000,
          eligibleLineIds: 'ALL',
        },
      }),
    );
    expect(t.discountUsdCents).toBe(5000);
  });

  it('PERCENT coupon rounds half up on the eligible subtotal', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 1005 })],
        coupon: {
          code: 'X',
          type: 'PERCENT',
          valueBps: 1500,
          valueUsdCents: null,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
      }),
    );
    // 1005 * 0.15 = 150.75 → 151
    expect(t.discountUsdCents).toBe(151);
  });

  it('PERCENT coupon applies only to eligible lines', () => {
    const t = computeCartTotals(
      base({
        lines: [
          line({ lineId: 'a', priceUsdCents: 50_000 }),
          line({ lineId: 'b', variantId: 'v2', productId: 'p2', priceUsdCents: 30_000 }),
        ],
        coupon: {
          code: 'X',
          type: 'PERCENT',
          valueBps: 1000,
          valueUsdCents: null,
          maxDiscountUsdCents: null,
          eligibleLineIds: ['b'],
        },
      }),
    );
    expect(t.discountUsdCents).toBe(3000);
    expect(t.lines.find((l) => l.lineId === 'a')?.couponEligible).toBe(false);
    expect(t.lines.find((l) => l.lineId === 'b')?.couponEligible).toBe(true);
  });

  it('FIXED coupon never exceeds the eligible subtotal (total never below 0)', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 2000 })],
        coupon: {
          code: 'X',
          type: 'FIXED',
          valueBps: null,
          valueUsdCents: 5000,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
      }),
    );
    expect(t.discountUsdCents).toBe(2000);
    expect(t.totalUsdCents).toBe(0);
  });

  it('FIXED coupon applies its full value when eligible subtotal is larger', () => {
    const t = computeCartTotals(
      base({
        coupon: {
          code: 'X',
          type: 'FIXED',
          valueBps: null,
          valueUsdCents: 5000,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
      }),
    );
    expect(t.discountUsdCents).toBe(5000);
  });

  it('coupon with no eligible lines yields zero discount and couponApplied=false', () => {
    const t = computeCartTotals(
      base({
        coupon: {
          code: 'X',
          type: 'PERCENT',
          valueBps: 1000,
          valueUsdCents: null,
          maxDiscountUsdCents: null,
          eligibleLineIds: [],
        },
      }),
    );
    expect(t.discountUsdCents).toBe(0);
    expect(t.couponApplied).toBe(false);
  });

  it('coupon percentage is computed on promotion prices, not list prices', () => {
    const t = computeCartTotals(
      base({
        promotions: [
          {
            productId: 'p1',
            variantId: null,
            promotionPriceUsdCents: 80_000,
            startsAt: new Date(0),
            endsAt: new Date('2099-01-01'),
            status: 'ACTIVE',
            badgeText: null,
          },
        ],
        coupon: {
          code: 'X',
          type: 'PERCENT',
          valueBps: 1000,
          valueUsdCents: null,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
      }),
    );
    expect(t.discountUsdCents).toBe(8000);
  });
});

describe('computeCartTotals — loyalty', () => {
  it('redeems points at redeemPointsPerUsd (100 points = USD 1)', () => {
    const t = computeCartTotals(
      base({ loyalty: { pointsToRedeem: 2500, redeemPointsPerUsd: 100, maxRedeemBps: 5000 } }),
    );
    expect(t.loyaltyDiscountUsdCents).toBe(2500);
    expect(t.loyaltyPointsRedeemed).toBe(2500);
    expect(t.totalUsdCents).toBe(97_500);
  });

  it('caps loyalty at 50% of subtotal-after-coupon and reports points actually used', () => {
    const t = computeCartTotals(
      base({
        coupon: {
          code: 'X',
          type: 'FIXED',
          valueBps: null,
          valueUsdCents: 20_000,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
        loyalty: { pointsToRedeem: 100_000, redeemPointsPerUsd: 100, maxRedeemBps: 5000 },
      }),
    );
    // subtotal 100000 - coupon 20000 = 80000; cap 50% = 40000
    expect(t.loyaltyDiscountUsdCents).toBe(40_000);
    expect(t.loyaltyPointsRedeemed).toBe(40_000);
    expect(t.totalUsdCents).toBe(40_000);
  });

  it('loyalty applies after coupon and never pushes the total below 0', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 1000 })],
        coupon: {
          code: 'X',
          type: 'FIXED',
          valueBps: null,
          valueUsdCents: 1000,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
        loyalty: { pointsToRedeem: 500, redeemPointsPerUsd: 100, maxRedeemBps: 5000 },
      }),
    );
    expect(t.loyaltyDiscountUsdCents).toBe(0);
    expect(t.loyaltyPointsRedeemed).toBe(0);
    expect(t.totalUsdCents).toBe(0);
  });
});

const NAIROBI = { feeUsdCents: 300, freeShippingThresholdUsdCents: 50_000 };
const MOMBASA = { feeUsdCents: 700, freeShippingThresholdUsdCents: null };

describe('computeCartTotals — shipping', () => {
  it('charges the zone fee below the threshold and reports remaining amount', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 20_000 })],
        shipping: { fulfilmentType: 'DELIVERY', zone: NAIROBI },
      }),
    );
    expect(t.shippingUsdCents).toBe(300);
    expect(t.freeShippingRemainingUsdCents).toBe(30_000);
    expect(t.totalUsdCents).toBe(20_300);
  });

  it('is free at exactly the threshold', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 50_000 })],
        shipping: { fulfilmentType: 'DELIVERY', zone: NAIROBI },
      }),
    );
    expect(t.shippingUsdCents).toBe(0);
    expect(t.freeShippingRemainingUsdCents).toBeNull();
  });

  it('threshold is evaluated on subtotal after coupon', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 50_000 })],
        coupon: {
          code: 'X',
          type: 'FIXED',
          valueBps: null,
          valueUsdCents: 1000,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
        shipping: { fulfilmentType: 'DELIVERY', zone: NAIROBI },
      }),
    );
    expect(t.shippingUsdCents).toBe(300);
    expect(t.freeShippingRemainingUsdCents).toBe(1000);
  });

  it('zone without threshold always charges the fee', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 900_000 })],
        shipping: { fulfilmentType: 'DELIVERY', zone: MOMBASA },
      }),
    );
    expect(t.shippingUsdCents).toBe(700);
    expect(t.freeShippingRemainingUsdCents).toBeNull();
  });

  it('FREE_SHIPPING coupon zeroes shipping, has no line discount, and counts as applied', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 20_000 })],
        coupon: {
          code: 'SHIPFREE',
          type: 'FREE_SHIPPING',
          valueBps: null,
          valueUsdCents: null,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
        shipping: { fulfilmentType: 'DELIVERY', zone: MOMBASA },
      }),
    );
    expect(t.discountUsdCents).toBe(0);
    expect(t.shippingUsdCents).toBe(0);
    expect(t.couponApplied).toBe(true);
    expect(t.totalUsdCents).toBe(20_000);
  });

  it('FREE_SHIPPING coupon with no eligible lines does nothing', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 20_000 })],
        coupon: {
          code: 'SHIPFREE',
          type: 'FREE_SHIPPING',
          valueBps: null,
          valueUsdCents: null,
          maxDiscountUsdCents: null,
          eligibleLineIds: [],
        },
        shipping: { fulfilmentType: 'DELIVERY', zone: MOMBASA },
      }),
    );
    expect(t.shippingUsdCents).toBe(700);
    expect(t.couponApplied).toBe(false);
  });

  it('pickup is always free with no remaining amount', () => {
    const t = computeCartTotals(base({ shipping: { fulfilmentType: 'PICKUP' } }));
    expect(t.shippingUsdCents).toBe(0);
    expect(t.freeShippingRemainingUsdCents).toBeNull();
  });

  it('UNKNOWN fulfilment (cart page) leaves shipping null but reports remaining from the reference zone', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 20_000 })],
        shipping: { fulfilmentType: 'UNKNOWN', referenceZone: NAIROBI },
      }),
    );
    expect(t.shippingUsdCents).toBeNull();
    expect(t.freeShippingRemainingUsdCents).toBe(30_000);
    expect(t.totalUsdCents).toBe(20_000);
  });

  it('UNKNOWN fulfilment with no reference zone reports nothing', () => {
    const t = computeCartTotals(base({ shipping: { fulfilmentType: 'UNKNOWN', referenceZone: null } }));
    expect(t.shippingUsdCents).toBeNull();
    expect(t.freeShippingRemainingUsdCents).toBeNull();
  });
});

describe('computeCartTotals — VAT (tax-inclusive)', () => {
  it.each([
    ['SO', 0, 0],
    ['KE', 1600, 13_793], // 100000 * 1600 / 11600 = 13793.1
    ['ET', 1500, 13_043], // 100000 * 1500 / 11500 = 13043.48
    ['DJ', 1000, 9_091], // 100000 * 1000 / 11000 = 9090.9
    ['UG', 1800, 15_254], // 100000 * 1800 / 11800 = 15254.2
  ])('%s vatBps=%i → tax %i on a 100000-cent total', (_c, vatBps, expected) => {
    const t = computeCartTotals(base({ vatBps }));
    expect(t.taxUsdCents).toBe(expected);
    expect(t.totalUsdCents).toBe(100_000); // tax is included, never added
  });

  it('tax is computed on the final total including shipping and after discounts', () => {
    const t = computeCartTotals(
      base({
        lines: [line({ priceUsdCents: 20_000 })],
        coupon: {
          code: 'X',
          type: 'FIXED',
          valueBps: null,
          valueUsdCents: 2000,
          maxDiscountUsdCents: null,
          eligibleLineIds: 'ALL',
        },
        shipping: { fulfilmentType: 'DELIVERY', zone: NAIROBI },
        vatBps: 1600,
      }),
    );
    // 20000 - 2000 + 300 = 18300 → 18300*1600/11600 = 2524.1
    expect(t.totalUsdCents).toBe(18_300);
    expect(t.taxUsdCents).toBe(2524);
  });
});

describe('computeCartTotals — currency conversion (once, at the total, ceil)', () => {
  it('USD passes through unchanged', () => {
    const t = computeCartTotals(base({ lines: [line({ priceUsdCents: 129_999 })] }));
    expect(t.totalMinor).toBe(129_999);
    expect(t.currency).toBe('USD');
  });

  it('KES rounds up to the nearest 10 KES (1000 minor)', () => {
    const t = computeCartTotals(
      base({ lines: [line({ priceUsdCents: 129_900 })], currency: { code: 'KES', rate: '129' } }),
    );
    // 1299.00 * 129 = 167571.00 KES → 16757100 minor → ceil to 1000 → 16758000
    expect(t.totalMinor).toBe(16_758_000);
    expect(t.exchangeRate).toBe('129');
  });

  it('SOS rounds up to the nearest 500', () => {
    const t = computeCartTotals(
      base({ lines: [line({ priceUsdCents: 129_900 })], currency: { code: 'SOS', rate: '571' } }),
    );
    // 1299 * 571 = 741729 → ceil 500 → 742000
    expect(t.totalMinor).toBe(742_000);
  });

  it('UGX rounds up to the nearest 1000', () => {
    const t = computeCartTotals(
      base({ lines: [line({ priceUsdCents: 129_900 })], currency: { code: 'UGX', rate: '3700' } }),
    );
    // 1299 * 3700 = 4806300 → 4807000
    expect(t.totalMinor).toBe(4_807_000);
  });

  it('DJF rounds up to the nearest 100', () => {
    const t = computeCartTotals(
      base({ lines: [line({ priceUsdCents: 129_900 })], currency: { code: 'DJF', rate: '178' } }),
    );
    // 1299 * 178 = 231222 → 231300
    expect(t.totalMinor).toBe(231_300);
  });

  it('ETB rounds up to the nearest 10 ETB', () => {
    const t = computeCartTotals(
      base({ lines: [line({ priceUsdCents: 129_900 })], currency: { code: 'ETB', rate: '145' } }),
    );
    // 1299 * 145 = 188355.00 → 18835500 → ceil 1000 → 18836000
    expect(t.totalMinor).toBe(18_836_000);
  });

  it('a fractional rate is handled without float drift', () => {
    const t = computeCartTotals(
      base({ lines: [line({ priceUsdCents: 1000 })], currency: { code: 'KES', rate: '129.37' } }),
    );
    // 10.00 * 129.37 = 1293.70 KES = 129370 minor → ceil 1000 → 130000
    expect(t.totalMinor).toBe(130_000);
  });

  it('a zero total converts to zero', () => {
    const t = computeCartTotals(base({ lines: [], currency: { code: 'KES', rate: '129' } }));
    expect(t.totalMinor).toBe(0);
  });
});

describe('computeCartTotals — invariants', () => {
  it('total = subtotal − discount − loyalty + shipping for a mixed cart', () => {
    const t = computeCartTotals(
      base({
        lines: [
          line({ lineId: 'a', priceUsdCents: 45_000, quantity: 2 }),
          line({ lineId: 'b', variantId: 'v2', productId: 'p2', priceUsdCents: 12_345, quantity: 3 }),
        ],
        coupon: {
          code: 'X',
          type: 'PERCENT',
          valueBps: 1250,
          valueUsdCents: null,
          maxDiscountUsdCents: 10_000,
          eligibleLineIds: ['b'],
        },
        loyalty: { pointsToRedeem: 1234, redeemPointsPerUsd: 100, maxRedeemBps: 5000 },
        shipping: { fulfilmentType: 'DELIVERY', zone: MOMBASA },
        vatBps: 1600,
      }),
    );
    const expected =
      t.subtotalUsdCents - t.discountUsdCents - t.loyaltyDiscountUsdCents + (t.shippingUsdCents ?? 0);
    expect(t.totalUsdCents).toBe(expected);
    for (const v of [
      t.subtotalUsdCents,
      t.discountUsdCents,
      t.loyaltyDiscountUsdCents,
      t.taxUsdCents,
      t.totalUsdCents,
      t.totalMinor,
    ]) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('rejects non-integer or negative quantities and prices', () => {
    expect(() => computeCartTotals(base({ lines: [line({ quantity: 1.5 })] }))).toThrow(/quantity/);
    expect(() => computeCartTotals(base({ lines: [line({ priceUsdCents: -1 })] }))).toThrow(/priceUsdCents/);
  });
});
