import { getEffectivePrice } from './effective-price';
import { convertUsdCents } from '@/lib/money';
import type {
  CartTotals,
  ComputeCartTotalsInput,
  PricedLine,
  PricingCouponInput,
  PricingShippingInput,
} from './types';

function assertInt(n: number, name: string): void {
  if (!Number.isInteger(n) || n < 0)
    throw new Error(`pricing: ${name} must be a non-negative integer, got ${n}`);
}

export function priceLines(
  input: Pick<ComputeCartTotalsInput, 'lines' | 'promotions' | 'now' | 'coupon'>,
): PricedLine[] {
  return input.lines.map((l) => {
    assertInt(l.quantity, 'quantity');
    assertInt(l.priceUsdCents, 'priceUsdCents');
    const promos = input.promotions.filter(
      (p) =>
        p.status !== 'DISABLED' &&
        (p.variantId === l.variantId || (p.variantId === null && p.productId === l.productId)),
    );
    const eff = getEffectivePrice(
      {
        id: l.variantId,
        productId: l.productId,
        priceUsdCents: l.priceUsdCents,
        compareAtUsdCents: l.compareAtUsdCents,
      },
      promos,
      input.now,
    );
    const couponEligible =
      input.coupon !== null &&
      (input.coupon.eligibleLineIds === 'ALL' || input.coupon.eligibleLineIds.includes(l.lineId));
    return {
      lineId: l.lineId,
      variantId: l.variantId,
      quantity: l.quantity,
      unitUsdCents: eff.unitUsdCents,
      compareAtUsdCents: eff.compareAtUsdCents,
      lineTotalUsdCents: eff.unitUsdCents * l.quantity,
      promotion: eff.promotion,
      couponEligible,
    };
  });
}

export function couponDiscount(coupon: PricingCouponInput | null, lines: readonly PricedLine[]): number {
  if (!coupon) return 0;
  const eligible = lines.filter((l) => l.couponEligible).reduce((s, l) => s + l.lineTotalUsdCents, 0);
  if (eligible <= 0) return 0;
  switch (coupon.type) {
    case 'PERCENT': {
      const bps = coupon.valueBps ?? 0;
      let d = Math.round((eligible * bps) / 10_000);
      if (coupon.maxDiscountUsdCents !== null) d = Math.min(d, coupon.maxDiscountUsdCents);
      return Math.min(d, eligible);
    }
    case 'FIXED':
      return Math.min(coupon.valueUsdCents ?? 0, eligible);
    case 'FREE_SHIPPING':
      return 0;
  }
}

export function loyaltyDiscount(
  loyalty: ComputeCartTotalsInput['loyalty'],
  subtotalAfterCoupon: number,
): { discountUsdCents: number; pointsRedeemed: number } {
  assertInt(loyalty.pointsToRedeem, 'pointsToRedeem');
  if (loyalty.pointsToRedeem === 0 || subtotalAfterCoupon <= 0)
    return { discountUsdCents: 0, pointsRedeemed: 0 };
  // 100 points = USD 1.00 → cents per point = 100 / redeemPointsPerUsd
  const requested = Math.floor((loyalty.pointsToRedeem * 100) / loyalty.redeemPointsPerUsd);
  const cap = Math.floor((subtotalAfterCoupon * loyalty.maxRedeemBps) / 10_000);
  const discount = Math.max(0, Math.min(requested, cap));
  const pointsRedeemed = Math.ceil((discount * loyalty.redeemPointsPerUsd) / 100);
  return { discountUsdCents: discount, pointsRedeemed };
}

export function shippingFee(
  shipping: PricingShippingInput,
  coupon: PricingCouponInput | null,
  subtotalAfterCoupon: number,
): { shippingUsdCents: number | null; freeShippingRemainingUsdCents: number | null } {
  if (shipping.fulfilmentType === 'PICKUP')
    return { shippingUsdCents: 0, freeShippingRemainingUsdCents: null };
  const zone = shipping.fulfilmentType === 'DELIVERY' ? shipping.zone : shipping.referenceZone;
  if (!zone) return { shippingUsdCents: null, freeShippingRemainingUsdCents: null };
  const threshold = zone.freeShippingThresholdUsdCents;
  const freeByCoupon = coupon?.type === 'FREE_SHIPPING';
  const freeByThreshold = threshold !== null && subtotalAfterCoupon >= threshold;
  const remaining =
    threshold !== null && !freeByCoupon && !freeByThreshold ? threshold - subtotalAfterCoupon : null;
  if (shipping.fulfilmentType === 'UNKNOWN')
    return { shippingUsdCents: null, freeShippingRemainingUsdCents: remaining };
  return {
    shippingUsdCents: freeByCoupon || freeByThreshold ? 0 : zone.feeUsdCents,
    freeShippingRemainingUsdCents: remaining,
  };
}

export function taxLine(taxableUsdCents: number, vatBps: number): number {
  assertInt(vatBps, 'vatBps');
  if (vatBps === 0 || taxableUsdCents <= 0) return 0;
  return Math.round((taxableUsdCents * vatBps) / (10_000 + vatBps));
}

export function computeCartTotals(input: ComputeCartTotalsInput): CartTotals {
  const lines = priceLines(input);
  const subtotalUsdCents = lines.reduce((s, l) => s + l.lineTotalUsdCents, 0);

  const discountUsdCents = couponDiscount(input.coupon, lines);
  const afterCoupon = Math.max(0, subtotalUsdCents - discountUsdCents);
  const couponApplied =
    input.coupon !== null &&
    (discountUsdCents > 0 || (input.coupon.type === 'FREE_SHIPPING' && lines.some((l) => l.couponEligible)));

  const loyalty = loyaltyDiscount(input.loyalty, afterCoupon);
  const afterLoyalty = Math.max(0, afterCoupon - loyalty.discountUsdCents);

  const ship = shippingFee(input.shipping, couponApplied ? input.coupon : null, afterCoupon);
  const totalUsdCents = afterLoyalty + (ship.shippingUsdCents ?? 0);
  const taxUsdCents = taxLine(totalUsdCents, input.vatBps);

  const totalMinor = convertUsdCents(totalUsdCents, input.currency.rate, input.currency.code).amount;

  return {
    lines,
    subtotalUsdCents,
    discountUsdCents,
    loyaltyDiscountUsdCents: loyalty.discountUsdCents,
    loyaltyPointsRedeemed: loyalty.pointsRedeemed,
    shippingUsdCents: ship.shippingUsdCents,
    taxUsdCents,
    totalUsdCents,
    totalMinor,
    currency: input.currency.code,
    exchangeRate: input.currency.rate,
    freeShippingRemainingUsdCents: ship.freeShippingRemainingUsdCents,
    couponApplied,
  };
}
