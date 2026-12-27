import type { CouponType, CurrencyCode, PromotionStatus } from '@prisma/client';

export interface PricingLineInput {
  lineId: string;
  variantId: string;
  productId: string;
  categoryId: string;
  categoryPath: string; // "laptops/gaming-laptops"
  brandId: string | null;
  quantity: number; // > 0
  priceUsdCents: number;
  compareAtUsdCents: number | null;
}

export interface PricingPromotionInput {
  productId: string | null;
  variantId: string | null;
  promotionPriceUsdCents: number;
  startsAt: Date;
  endsAt: Date;
  status: PromotionStatus;
  badgeText: string | null;
}

export interface PricingCouponInput {
  code: string;
  type: CouponType;
  valueBps: number | null;
  valueUsdCents: number | null;
  maxDiscountUsdCents: number | null;
  /** Line ids the coupon applies to; 'ALL' when the coupon has no category/brand/product constraints. */
  eligibleLineIds: readonly string[] | 'ALL';
}

export type PricingShippingInput =
  | { fulfilmentType: 'PICKUP' }
  | {
      fulfilmentType: 'DELIVERY';
      zone: { feeUsdCents: number; freeShippingThresholdUsdCents: number | null };
    }
  | {
      fulfilmentType: 'UNKNOWN';
      referenceZone: { feeUsdCents: number; freeShippingThresholdUsdCents: number | null } | null;
    };

export interface PricingLoyaltyInput {
  pointsToRedeem: number; // >= 0
  redeemPointsPerUsd: number; // Setting loyalty.redeemPointsPerUsd (100)
  maxRedeemBps: number; // Setting loyalty.maxRedeemBps (5000)
}

export interface ComputeCartTotalsInput {
  lines: readonly PricingLineInput[];
  promotions: readonly PricingPromotionInput[];
  coupon: PricingCouponInput | null;
  loyalty: PricingLoyaltyInput;
  shipping: PricingShippingInput;
  vatBps: number; // CountryConfig.vatBps
  currency: { code: CurrencyCode; rate: string }; // 1 USD = rate × currency; "1" for USD
  now: Date;
}

export interface PricedLine {
  lineId: string;
  variantId: string;
  quantity: number;
  unitUsdCents: number;
  compareAtUsdCents: number | null;
  lineTotalUsdCents: number;
  promotion: { endsAt: Date; badge: string | null } | null;
  couponEligible: boolean;
}

export interface CartTotals {
  lines: PricedLine[];
  subtotalUsdCents: number;
  discountUsdCents: number;
  loyaltyDiscountUsdCents: number;
  loyaltyPointsRedeemed: number;
  shippingUsdCents: number | null; // null when fulfilment UNKNOWN (cart page before checkout)
  taxUsdCents: number;
  totalUsdCents: number;
  totalMinor: number; // converted once, ceil-rounded per 07 §3
  currency: CurrencyCode;
  exchangeRate: string;
  freeShippingRemainingUsdCents: number | null;
  couponApplied: boolean; // false when coupon given but discount would be 0 and type != FREE_SHIPPING
}
