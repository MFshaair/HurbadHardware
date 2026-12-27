import { randomBytes } from 'node:crypto';
import {
  Prisma,
  type CountryCode,
  type CurrencyCode,
  type FulfilmentType,
  type Locale,
  type PaymentMethod,
} from '@prisma/client';
import { db, type Tx } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { variantLabel } from '@/features/catalog';
import { loadCartAggregate, toCouponLines, toPricingLines } from '@/features/cart';
import { computeCartTotals } from '@/features/pricing';
import type { PricingPromotionInput, PricingShippingInput } from '@/features/pricing';
import { reserveRedemption, validateCoupon } from '@/features/coupons';
import { getReservationMinutes, reserveForOrder, warehouseForCountry } from '@/features/inventory';
import { getRate } from '@/features/currency';
import { getBalance, getLoyaltySettings, maxRedeemablePoints } from '@/features/loyalty';
import { withUniqueOrderNumber } from './order-number';

export interface OrderAddressSnapshot {
  fullName: string;
  phone: string;
  country: CountryCode;
  city: string;
  district: string | null;
  street: string | null;
  landmark: string | null;
  directions: string | null;
}

export type OrderFulfilment =
  | { type: 'DELIVERY'; zoneId: string; address: OrderAddressSnapshot }
  | { type: 'PICKUP'; warehouseId: string };

export interface CreateOrderInput {
  cartId: string;
  identity: { userId: string | null; cartToken: string };
  locale: Locale;
  country: CountryCode;
  currency: CurrencyCode;
  paymentMethod: PaymentMethod;
  contact: { name: string; phone: string; email: string | null; whatsappOptIn: boolean };
  fulfilment: OrderFulfilment;
  loyaltyPointsToRedeem: number;
  customerNotes: string | null;
  now?: Date;
}

export interface CreateOrderResult {
  orderId: string;
  orderNumber: string;
  totalUsdCents: number;
  totalMinor: number;
  currency: CurrencyCode;
}

/** 05 §8 — the single transaction that turns a cart into an order. */
export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  const now = input.now ?? new Date();

  const cart = await loadCartAggregate({
    userId: input.identity.userId,
    cartToken: input.identity.cartToken,
  });
  if (cart?.id !== input.cartId)
    throw new AppError('NOT_FOUND', 'Cart is no longer active', { cartId: input.cartId }, 404);
  if (cart.items.length === 0) throw new AppError('CART_EMPTY', 'Cart is empty', undefined, 409);

  const lines = toPricingLines(cart, now);
  const promotions: PricingPromotionInput[] = [];
  for (const item of cart.items) {
    for (const p of [...item.variant.product.promotions, ...item.variant.promotions]) {
      promotions.push({
        productId: p.productId,
        variantId: p.variantId,
        promotionPriceUsdCents: p.promotionPriceUsdCents,
        startsAt: p.startsAt,
        endsAt: p.endsAt,
        status: p.status,
        badgeText: p.badgeText,
      });
    }
  }

  const warehouse = await warehouseForCountry(input.country);

  let zone: { id: string; feeUsdCents: number; freeShippingThresholdUsdCents: number | null } | null = null;
  let shipping: PricingShippingInput;
  if (input.fulfilment.type === 'DELIVERY') {
    zone = await db.deliveryZone.findFirst({
      where: { id: input.fulfilment.zoneId, isActive: true },
      select: { id: true, feeUsdCents: true, freeShippingThresholdUsdCents: true },
    });
    if (!zone)
      throw new AppError(
        'DELIVERY_ZONE_UNAVAILABLE',
        'Delivery zone unavailable',
        { zoneId: input.fulfilment.zoneId },
        409,
      );
    shipping = { fulfilmentType: 'DELIVERY', zone };
  } else {
    shipping = { fulfilmentType: 'PICKUP' };
  }

  const fulfilmentType: FulfilmentType = input.fulfilment.type;
  const countryConfig = await db.countryConfig.findUniqueOrThrow({ where: { country: input.country } });

  // Price re-validation: the customer pays the price they were last shown, or we stop.
  const firstPass = computeCartTotals({
    lines,
    promotions,
    coupon: null,
    loyalty: { pointsToRedeem: 0, redeemPointsPerUsd: 100, maxRedeemBps: 5000 },
    shipping,
    vatBps: 0,
    currency: { code: 'USD', rate: '1' },
    now,
  });
  const pricedByVariant = new Map(firstPass.lines.map((l) => [l.variantId, l]));
  for (const item of cart.items) {
    const priced = pricedByVariant.get(item.variantId);
    if (!priced)
      throw new AppError(
        'PRODUCT_UNAVAILABLE',
        'Line is no longer purchasable',
        { variantId: item.variantId },
        409,
      );
    if (priced.unitUsdCents !== item.unitPriceUsdCentsSeen) {
      throw new AppError(
        'PRICE_CHANGED',
        'Prices changed since the cart was last viewed',
        { variantId: item.variantId, was: item.unitPriceUsdCentsSeen, now: priced.unitUsdCents },
        409,
      );
    }
  }

  let couponInput: Awaited<ReturnType<typeof validateCoupon>> | null = null;
  if (cart.coupon) {
    couponInput = await validateCoupon({
      coupon: cart.coupon,
      lines: toCouponLines(cart, firstPass.lines),
      userId: input.identity.userId,
      now,
    });
  }

  // Loyalty: the cap is always recomputed server-side; the client number is only an upper bound request.
  const loyaltySettings = await getLoyaltySettings();
  let loyaltyPoints = 0;
  if (input.identity.userId && input.loyaltyPointsToRedeem > 0) {
    const balance = await getBalance(input.identity.userId, now);
    const preview = computeCartTotals({
      lines,
      promotions,
      coupon: couponInput,
      loyalty: {
        pointsToRedeem: 0,
        redeemPointsPerUsd: loyaltySettings.redeemPointsPerUsd,
        maxRedeemBps: loyaltySettings.maxRedeemBps,
      },
      shipping,
      vatBps: countryConfig.vatBps,
      currency: { code: 'USD', rate: '1' },
      now,
    });
    loyaltyPoints = maxRedeemablePoints({
      balance: Math.min(balance, input.loyaltyPointsToRedeem),
      subtotalAfterCouponUsdCents: preview.subtotalUsdCents - preview.discountUsdCents,
      maxRedeemBps: loyaltySettings.maxRedeemBps,
    });
  }

  const rate = await getRate(input.currency);
  const totals = computeCartTotals({
    lines,
    promotions,
    coupon: couponInput,
    loyalty: {
      pointsToRedeem: loyaltyPoints,
      redeemPointsPerUsd: loyaltySettings.redeemPointsPerUsd,
      maxRedeemBps: loyaltySettings.maxRedeemBps,
    },
    shipping,
    vatBps: countryConfig.vatBps,
    currency: { code: input.currency, rate },
    now,
  });

  // 03 §1 invariant, asserted here exactly as the spec requires.
  const expected =
    totals.subtotalUsdCents -
    totals.discountUsdCents -
    totals.loyaltyDiscountUsdCents +
    (totals.shippingUsdCents ?? 0);
  if (totals.totalUsdCents !== expected)
    throw new AppError('INTERNAL', 'Order total invariant violated', { totals }, 500);

  const variants = await db.productVariant.findMany({
    where: { id: { in: cart.items.map((i) => i.variantId) } },
    select: {
      id: true,
      sku: true,
      productId: true,
      options: true,
      product: {
        select: {
          name: true,
          warrantyMonths: true,
          translations: { select: { locale: true, name: true } },
          media: { where: { kind: 'IMAGE' }, orderBy: { position: 'asc' }, take: 1, select: { key: true } },
        },
      },
    },
  });
  const variantById = new Map(variants.map((v) => [v.id, v]));

  const reservationMinutes = await getReservationMinutes();
  const isGuest = input.identity.userId === null;

  const created = await withUniqueOrderNumber((orderNumber) =>
    db.$transaction(
      async (tx: Tx) => {
        const order = await tx.order.create({
          data: {
            orderNumber,
            userId: input.identity.userId,
            guestToken: isGuest ? input.identity.cartToken : null,
            status: 'PENDING_PAYMENT',
            locale: input.locale,
            country: input.country,
            currency: input.currency,
            exchangeRate: rate,
            subtotalUsdCents: totals.subtotalUsdCents,
            discountUsdCents: totals.discountUsdCents,
            loyaltyDiscountUsdCents: totals.loyaltyDiscountUsdCents,
            shippingUsdCents: totals.shippingUsdCents ?? 0,
            taxUsdCents: totals.taxUsdCents,
            totalUsdCents: totals.totalUsdCents,
            totalMinor: totals.totalMinor,
            contactName: input.contact.name,
            contactPhone: input.contact.phone,
            contactEmail: input.contact.email,
            whatsappOptIn: input.contact.whatsappOptIn,
            fulfilmentType,
            shippingAddress:
              input.fulfilment.type === 'DELIVERY'
                ? (input.fulfilment.address as unknown as Prisma.InputJsonObject)
                : Prisma.DbNull,
            pickupWarehouseId: input.fulfilment.type === 'PICKUP' ? input.fulfilment.warehouseId : null,
            deliveryZoneId: zone?.id ?? null,
            warehouseId: warehouse.id,
            couponId: cart.coupon?.id ?? null,
            loyaltyPointsRedeemed: loyaltyPoints,
            customerNotes: input.customerNotes,
            items: {
              create: totals.lines.map((line) => {
                const v = variantById.get(line.variantId);
                if (!v)
                  throw new AppError(
                    'PRODUCT_UNAVAILABLE',
                    'Variant no longer exists',
                    { variantId: line.variantId },
                    409,
                  );
                const translated = v.product.translations.find((t) => t.locale === input.locale)?.name;
                return {
                  variantId: v.id,
                  productId: v.productId,
                  productName: translated ?? v.product.name,
                  variantLabel: variantLabel(v.options, input.locale),
                  sku: v.sku,
                  imageKey: v.product.media[0]?.key ?? null,
                  quantity: line.quantity,
                  unitPriceUsdCents: line.unitUsdCents,
                  compareAtUsdCents: line.compareAtUsdCents,
                  lineTotalUsdCents: line.lineTotalUsdCents,
                  warrantyMonths: v.product.warrantyMonths,
                };
              }),
            },
            statusHistory: {
              create: {
                from: null,
                to: 'PENDING_PAYMENT',
                actorId: null,
                note: `method:${input.paymentMethod}`,
              },
            },
          },
          select: { id: true, orderNumber: true },
        });

        await reserveForOrder(tx, {
          orderId: order.id,
          cartId: cart.id,
          warehouseId: warehouse.id,
          minutes: reservationMinutes,
          now,
          lines: totals.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
        });

        if (cart.coupon && totals.discountUsdCents > 0) {
          await reserveRedemption(tx, cart.coupon.id);
          await tx.couponRedemption.create({
            data: {
              couponId: cart.coupon.id,
              userId: input.identity.userId,
              orderId: order.id,
              discountUsdCents: totals.discountUsdCents,
            },
          });
        }

        if (loyaltyPoints > 0 && input.identity.userId) {
          await tx.loyaltyTransaction.create({
            data: {
              userId: input.identity.userId,
              type: 'REDEEM',
              points: -loyaltyPoints,
              orderId: order.id,
              note: `Redeemed on ${order.orderNumber}`,
            },
          });
        }

        // Cart becomes CONVERTED and releases the cookie token to a brand-new empty cart.
        await tx.cart.update({
          where: { id: cart.id },
          data: { status: 'CONVERTED', token: `converted_${order.id}_${randomBytes(6).toString('hex')}` },
        });
        await tx.cart.create({
          data: {
            token: input.identity.cartToken,
            userId: input.identity.userId,
            currency: cart.currency,
            status: 'ACTIVE',
            lastActivityAt: now,
          },
        });

        return order;
      },
      { timeout: 20_000 },
    ),
  );

  logger.info('order created', {
    orderId: created.id,
    orderNumber: created.orderNumber,
    totalUsdCents: totals.totalUsdCents,
    currency: input.currency,
  });
  return {
    orderId: created.id,
    orderNumber: created.orderNumber,
    totalUsdCents: totals.totalUsdCents,
    totalMinor: totals.totalMinor,
    currency: input.currency,
  };
}
