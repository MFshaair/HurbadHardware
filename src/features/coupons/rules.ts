import type { CouponType } from '@prisma/client';
import { AppError } from '@/lib/errors';
import type { PricingCouponInput } from '@/features/pricing';

export interface CouponLike {
  id: string;
  code: string;
  type: CouponType;
  valueBps: number | null;
  valueUsdCents: number | null;
  maxDiscountUsdCents: number | null;
  minSubtotalUsdCents: number;
  firstOrderOnly: boolean;
  perUserLimit: number | null;
  globalLimit: number | null;
  redemptionCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  isActive: boolean;
  categoryIds: readonly string[];
  brandIds: readonly string[];
  productIds: readonly string[];
}

export interface CouponLineInput {
  lineId: string;
  productId: string;
  categoryId: string;
  categoryPath: string;
  brandId: string | null;
  lineTotalUsdCents: number;
}

export interface CouponRuleInput {
  coupon: CouponLike;
  lines: readonly CouponLineInput[];
  userId: string | null;
  userOrderCount: number;
  userRedemptionCount: number;
  now: Date;
}

/** 'ALL' when the coupon carries no category/brand/product constraint; otherwise the matching line ids (OR across the three kinds). */
export function eligibleLineIds(
  coupon: CouponLike,
  lines: readonly CouponLineInput[],
): readonly string[] | 'ALL' {
  const constrained =
    coupon.categoryIds.length > 0 || coupon.brandIds.length > 0 || coupon.productIds.length > 0;
  if (!constrained) return 'ALL';
  const cats = new Set(coupon.categoryIds);
  const brands = new Set(coupon.brandIds);
  const products = new Set(coupon.productIds);
  return lines
    .filter(
      (l) =>
        products.has(l.productId) || (l.brandId !== null && brands.has(l.brandId)) || cats.has(l.categoryId),
    )
    .map((l) => l.lineId);
}

export function validateCouponRules(input: CouponRuleInput): PricingCouponInput {
  const { coupon: c, lines, userId, userOrderCount, userRedemptionCount, now } = input;
  const meta = { code: c.code };

  if (!c.isActive) throw new AppError('COUPON_INACTIVE', `Coupon ${c.code} is inactive`, meta);
  if (c.startsAt !== null && now < c.startsAt) {
    throw new AppError('COUPON_NOT_STARTED', `Coupon ${c.code} has not started`, {
      ...meta,
      startsAt: c.startsAt.toISOString(),
    });
  }
  if (c.endsAt !== null && now >= c.endsAt) {
    throw new AppError('COUPON_EXPIRED', `Coupon ${c.code} has expired`, {
      ...meta,
      endsAt: c.endsAt.toISOString(),
    });
  }
  if (c.globalLimit !== null && c.redemptionCount >= c.globalLimit) {
    throw new AppError('COUPON_LIMIT_REACHED', `Coupon ${c.code} is fully redeemed`, meta);
  }

  const needsIdentity = c.firstOrderOnly || c.perUserLimit !== null;
  if (needsIdentity && userId === null)
    throw new AppError('COUPON_REQUIRES_LOGIN', `Coupon ${c.code} requires sign-in`, meta, 401);
  if (c.firstOrderOnly && userOrderCount > 0) {
    throw new AppError('COUPON_FIRST_ORDER_ONLY', `Coupon ${c.code} is for first orders only`, meta);
  }
  if (c.perUserLimit !== null && userRedemptionCount >= c.perUserLimit) {
    throw new AppError('COUPON_USER_LIMIT', `Coupon ${c.code} already used`, meta);
  }

  const eligible = eligibleLineIds(c, lines);
  const eligibleCount = eligible === 'ALL' ? lines.length : eligible.length;
  if (eligibleCount === 0)
    throw new AppError('COUPON_NOT_APPLICABLE', `Coupon ${c.code} does not apply to this cart`, meta);

  const cartSubtotal = lines.reduce((s, l) => s + l.lineTotalUsdCents, 0);
  if (cartSubtotal < c.minSubtotalUsdCents) {
    throw new AppError('COUPON_MIN_SUBTOTAL', `Coupon ${c.code} needs a larger subtotal`, {
      minSubtotalUsdCents: c.minSubtotalUsdCents,
      code: c.code,
    });
  }

  return {
    code: c.code,
    type: c.type,
    valueBps: c.valueBps,
    valueUsdCents: c.valueUsdCents,
    maxDiscountUsdCents: c.maxDiscountUsdCents,
    eligibleLineIds: eligible,
  };
}
