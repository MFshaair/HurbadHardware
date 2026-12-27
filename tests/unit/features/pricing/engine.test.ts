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
