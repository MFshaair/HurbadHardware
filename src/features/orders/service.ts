import { randomBytes } from 'node:crypto';
import {
  Prisma,
  type CountryCode,
  type CurrencyCode,
  type FulfilmentType,
  type Locale,
  type Order,
  type OrderStatus,
  type PaymentMethod,
  type Role,
} from '@prisma/client';
import { db, type Tx } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { appUrl, env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { formatMoney } from '@/lib/money';
import { variantLabel } from '@/features/catalog';
import { loadCartAggregate, toCouponLines, toPricingLines } from '@/features/cart';
import { computeCartTotals } from '@/features/pricing';
import type { PricingPromotionInput, PricingShippingInput } from '@/features/pricing';
import { reserveRedemption, validateCoupon } from '@/features/coupons';
import {
  commitReservations,
  getReservationMinutes,
  releaseReservations,
  reserveForOrder,
  warehouseForCountry,
} from '@/features/inventory';
import { getRate } from '@/features/currency';
import { getBalance, getLoyaltySettings, maxRedeemablePoints, reverseForOrder } from '@/features/loyalty';
import { requestNotification } from '@/features/notifications';
import { withUniqueOrderNumber } from './order-number';
import { canTransition, type Actor } from './state-machine';
import { emitDomainEvent, type DomainEvent } from './events';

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

export interface OrderAccessContext {
  userId: string | null;
  role: Role | null;
  cartToken: string;
}
const STAFF_ROLES: readonly Role[] = ['STAFF', 'MANAGER', 'ADMIN'];

export function isOrderOwner(
  order: { userId: string | null; guestToken: string | null },
  ctx: OrderAccessContext,
): boolean {
  if (order.userId !== null) return ctx.userId === order.userId;
  return order.guestToken !== null && order.guestToken !== '' && order.guestToken === ctx.cartToken;
}

/** 11 §2. Non-owners get NOT_FOUND, never FORBIDDEN — an order id must not be probeable. */
export function assertOrderAccess(
  order: { id: string; userId: string | null; guestToken: string | null },
  ctx: OrderAccessContext,
): void {
  if (ctx.role !== null && STAFF_ROLES.includes(ctx.role)) return;
  if (isOrderOwner(order, ctx)) return;
  throw new AppError('NOT_FOUND', 'Order not found', { orderId: order.id }, 404);
}

const trackUrl = (o: { orderNumber: string; locale: Locale }) =>
  `${appUrl()}/${o.locale}/track?order=${o.orderNumber}`;
const payUrl = (o: { id: string; locale: Locale }) => `${appUrl()}/${o.locale}/checkout/pay/${o.id}`;

type QueuedNotification = Parameters<typeof requestNotification>[0];

/** D6: WhatsApp is only sent with consent; otherwise fall back to email. */
function orderRecipient(order: {
  userId: string | null;
  contactPhone: string;
  contactEmail: string | null;
  whatsappOptIn: boolean;
}) {
  return {
    userId: order.userId ?? undefined,
    phone: order.whatsappOptIn ? order.contactPhone : undefined,
    email: order.contactEmail ?? undefined,
  };
}

const SYSTEM_ACTOR_SETTING_KEY = 'system.actorUserId';
const SYSTEM_ACTOR_EMAIL = 'system@hurbad.local';

/**
 * RECONCILIATION C3 — system-initiated refunds (e.g. a guest order the system auto-cancels) are
 * attributed to a locked ADMIN user, cached in `Setting['system.actorUserId']`. Self-healing:
 * creates the user and the setting on first use rather than depending on a seed step running first.
 */
async function getSystemActorUserId(tx: Tx): Promise<string> {
  const setting = await tx.setting.findUnique({ where: { key: SYSTEM_ACTOR_SETTING_KEY } });
  if (typeof setting?.value === 'string') return setting.value;
  const user = await tx.user.upsert({
    where: { email: SYSTEM_ACTOR_EMAIL },
    create: { email: SYSTEM_ACTOR_EMAIL, name: 'System', role: 'ADMIN' },
    update: {},
  });
  await tx.setting.upsert({
    where: { key: SYSTEM_ACTOR_SETTING_KEY },
    create: { key: SYSTEM_ACTOR_SETTING_KEY, value: user.id },
    update: { value: user.id },
  });
  return user.id;
}

/**
 * 05 §1 — the only way an order changes status. Guard, mutate and run every side effect in one
 * transaction; queue notifications and emit domain events only after the commit succeeds.
 */
export async function transition(input: {
  orderId: string;
  to: OrderStatus;
  actor: Actor;
  note?: string;
  reason?: string;
  now?: Date;
}): Promise<Order> {
  const now = input.now ?? new Date();
  const notifications: QueuedNotification[] = [];
  const events: DomainEvent[] = [];

  const updated = await db.$transaction(
    async (tx: Tx) => {
      const order = await tx.order.findUnique({
        where: { id: input.orderId },
        include: { payments: true, items: true, shipments: true, couponRedemption: true },
      });
      if (!order) throw new AppError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId }, 404);
      if (order.status === input.to) return order; // idempotent

      const codPayment = order.payments.find((p) => p.method === 'COD') ?? null;
      const check = canTransition(
        { status: order.status, fulfilmentType: order.fulfilmentType, hasCodPayment: codPayment !== null },
        input.to,
        input.actor,
      );
      if (!check.ok)
        throw new AppError(
          check.code,
          check.reason,
          { orderId: order.id, from: order.status, to: input.to },
          check.code === 'FORBIDDEN' ? 403 : 409,
        );

      const actorId = input.actor.kind === 'staff' ? input.actor.userId : null;
      const data: Prisma.OrderUpdateInput = { status: input.to };
      const successfulPayment = order.payments.find((p) => p.status === 'SUCCEEDED') ?? null;
      const isCod = codPayment !== null && successfulPayment === null;

      switch (input.to) {
        case 'CONFIRMED': {
          await commitReservations(
            tx,
            { id: order.id, orderNumber: order.orderNumber, warehouseId: order.warehouseId },
            actorId,
          );
          for (const item of order.items) {
            await tx.product.update({
              where: { id: item.productId },
              data: { salesCount: { increment: item.quantity } },
            });
          }
          if (!isCod) data.paidAt = order.paidAt ?? now;
          events.push({
            name: isCod ? 'order/confirmed' : 'order/paid',
            data: { orderId: order.id, orderNumber: order.orderNumber },
          });
          notifications.push({
            templateKey: 'ORDER_CONFIRMED',
            ...orderRecipient(order),
            orderId: order.id,
            locale: order.locale,
            vars: {
              orderNumber: order.orderNumber,
              name: order.contactName,
              total: formatMoney({ amount: order.totalMinor, currency: order.currency }, order.locale),
              trackUrl: trackUrl(order),
            },
            dedupeKey: `ORDER_CONFIRMED:${order.id}`,
          });
          if (!isCod && successfulPayment) {
            notifications.push({
              templateKey: 'PAYMENT_RECEIVED',
              ...orderRecipient(order),
              locale: order.locale,
              vars: {
                orderNumber: order.orderNumber,
                amount: formatMoney(
                  { amount: successfulPayment.amountMinor, currency: successfulPayment.currency },
                  order.locale,
                ),
                method: successfulPayment.method,
                reference:
                  successfulPayment.receiptNumber ?? successfulPayment.providerRef ?? successfulPayment.id,
              },
              dedupeKey: `PAYMENT_RECEIVED:${order.id}`,
            });
          }
          break;
        }

        case 'PAYMENT_FAILED': {
          // Reservations stay ACTIVE until expiry so the customer can retry (05 §8).
          notifications.push({
            templateKey: 'PAYMENT_FAILED',
            ...orderRecipient(order),
            locale: order.locale,
            vars: { orderNumber: order.orderNumber, retryUrl: payUrl(order) },
            dedupeKey: `PAYMENT_FAILED:${order.id}:${order.payments.length}`,
          });
          break;
        }

        case 'CANCELLED': {
          await releaseReservations(
            tx,
            { id: order.id, orderNumber: order.orderNumber, warehouseId: order.warehouseId },
            actorId,
            true,
          );
          data.cancelledAt = now;
          data.cancelReason = input.reason ?? input.note ?? 'Cancelled';

          if (order.couponRedemption) {
            await tx.couponRedemption.delete({ where: { id: order.couponRedemption.id } });
            await tx.coupon.update({
              where: { id: order.couponRedemption.couponId },
              data: { redemptionCount: { decrement: 1 } },
            });
          }
          await reverseForOrder(order.id, tx);
          if (successfulPayment) {
            const requestedById = actorId ?? order.userId ?? (await getSystemActorUserId(tx));
            await tx.refund.create({
              data: {
                orderId: order.id,
                paymentId: successfulPayment.id,
                amountMinor: successfulPayment.amountMinor,
                currency: successfulPayment.currency,
                amountUsdCents: successfulPayment.amountUsdCents,
                status: 'REQUESTED',
                reason: data.cancelReason,
                restock: true,
                requestedById,
              },
            });
          }
          events.push({
            name: 'order/cancelled',
            data: { orderId: order.id, orderNumber: order.orderNumber },
          });
          notifications.push({
            templateKey: 'ORDER_CANCELLED',
            ...orderRecipient(order),
            locale: order.locale,
            vars: { orderNumber: order.orderNumber, reason: data.cancelReason },
            dedupeKey: `ORDER_CANCELLED:${order.id}`,
          });
          break;
        }

        case 'SHIPPED': {
          const shipment = order.shipments[0];
          if (!shipment)
            throw new AppError(
              'SHIPMENT_REQUIRED',
              'Add a shipment before marking the order shipped',
              { orderId: order.id },
              409,
            );
          await tx.shipment.update({
            where: { id: shipment.id },
            data: { shippedAt: shipment.shippedAt ?? now },
          });
          notifications.push({
            templateKey: 'ORDER_SHIPPED',
            ...orderRecipient(order),
            locale: order.locale,
            vars: {
              orderNumber: order.orderNumber,
              carrier: shipment.carrierName,
              trackingNumber: shipment.trackingNumber ?? '-',
              trackUrl: trackUrl(order),
            },
            dedupeKey: `ORDER_SHIPPED:${order.id}`,
          });
          break;
        }

        case 'OUT_FOR_DELIVERY': {
          notifications.push({
            templateKey: 'ORDER_OUT_FOR_DELIVERY',
            ...orderRecipient(order),
            locale: order.locale,
            vars: { orderNumber: order.orderNumber, supportWhatsapp: env.SUPPORT_WHATSAPP_E164 },
            dedupeKey: `ORDER_OUT_FOR_DELIVERY:${order.id}`,
          });
          break;
        }

        case 'DELIVERED': {
          data.deliveredAt = now;
          if (codPayment && codPayment.status !== 'SUCCEEDED') {
            await tx.payment.update({
              where: { id: codPayment.id },
              data: { status: 'SUCCEEDED', succeededAt: now },
            });
            data.paidAt = order.paidAt ?? now;
          }
          await tx.shipment.updateMany({
            where: { orderId: order.id, deliveredAt: null },
            data: { deliveredAt: now },
          });
          events.push({
            name: 'order/delivered',
            data: { orderId: order.id, orderNumber: order.orderNumber },
          });
          notifications.push({
            templateKey: 'ORDER_DELIVERED',
            ...orderRecipient(order),
            locale: order.locale,
            vars: {
              orderNumber: order.orderNumber,
              reviewUrl: `${appUrl()}/${order.locale}/account/orders/${order.orderNumber}`,
            },
            dedupeKey: `ORDER_DELIVERED:${order.id}`,
          });
          break;
        }

        case 'REFUNDED': {
          const neverShipped: OrderStatus[] = ['CONFIRMED', 'PROCESSING'];
          if (neverShipped.includes(order.status)) {
            await releaseReservations(
              tx,
              { id: order.id, orderNumber: order.orderNumber, warehouseId: order.warehouseId },
              actorId,
              true,
            );
          }
          await reverseForOrder(order.id, tx);
          const refunded =
            order.payments.find((p) => p.status === 'REFUNDED' || p.status === 'PARTIALLY_REFUNDED') ??
            successfulPayment;
          notifications.push({
            templateKey: 'REFUND_ISSUED',
            ...orderRecipient(order),
            locale: order.locale,
            vars: {
              orderNumber: order.orderNumber,
              amount: formatMoney(
                { amount: refunded?.amountMinor ?? order.totalMinor, currency: order.currency },
                order.locale,
              ),
              method: refunded?.method ?? 'MANUAL',
            },
            dedupeKey: `REFUND_ISSUED:${order.id}`,
          });
          break;
        }

        default:
          break; // PROCESSING and PENDING_PAYMENT have no side effects beyond the status row
      }

      const result = await tx.order.update({ where: { id: order.id }, data });
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          from: order.status,
          to: input.to,
          note: input.note ?? input.reason ?? null,
          actorId,
        },
      });
      return result;
    },
    { timeout: 20_000 },
  );

  for (const n of notifications) await requestNotification(n);
  for (const e of events) await emitDomainEvent(e);
  logger.info('order transitioned', { orderId: updated.id, to: updated.status, actor: input.actor.kind });
  return updated;
}

/** O6 — customer cancellation entry point used by the `cancelMyOrder` action (Task 20). */
export async function cancelOrder(input: { orderId: string; actor: Actor; reason: string }): Promise<Order> {
  return transition({ orderId: input.orderId, to: 'CANCELLED', actor: input.actor, reason: input.reason });
}

/**
 * 05 §8 — "Orders PENDING_PAYMENT > 24 h → CANCELLED by system."
 * Called by the Phase 4 Inngest cron `inventory/expire-reservations` alongside `expireReservations()`.
 */
export async function cancelStalePendingOrders(now = new Date()): Promise<{ cancelled: number }> {
  const cutoff = new Date(now.getTime() - 24 * 3_600_000);
  const stale = await db.order.findMany({
    where: { status: 'PENDING_PAYMENT', createdAt: { lt: cutoff } },
    select: { id: true },
  });
  let cancelled = 0;
  for (const o of stale) {
    try {
      await transition({
        orderId: o.id,
        to: 'CANCELLED',
        actor: { kind: 'system' },
        reason: 'Payment not completed within 24 hours',
        now,
      });
      cancelled += 1;
    } catch (e) {
      logger.error('failed to cancel stale pending order', { orderId: o.id, err: e });
    }
  }
  return { cancelled };
}

export async function getOrderByNumber(orderNumber: string) {
  return db.order.findUnique({
    where: { orderNumber },
    include: {
      items: true,
      payments: { orderBy: { createdAt: 'desc' } },
      shipments: { include: { events: { orderBy: { occurredAt: 'asc' } } } },
      statusHistory: { orderBy: { createdAt: 'asc' } },
      refunds: true,
      deliveryZone: true,
      warehouse: true,
    },
  });
}
export type OrderAggregate = NonNullable<Awaited<ReturnType<typeof getOrderByNumber>>>;

/** 09-admin.md §2.7 / 04 §11: which free-text shipment statuses drive the order state machine. */
export const SHIPMENT_EVENT_TO_ORDER_STATUS: Record<string, OrderStatus | null> = {
  PICKED_UP: 'SHIPPED',
  IN_TRANSIT: null,
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  FAILED_ATTEMPT: 'SHIPPED', // back to the carrier (05-payments.md §1)
};

export async function addShipment(
  input: {
    orderId: string;
    carrierName: string;
    trackingNumber?: string | null;
    trackingUrl?: string | null;
  },
  actorId: string,
) {
  const order = await db.order.findUnique({
    where: { id: input.orderId },
    select: { id: true, status: true },
  });
  if (!order) throw new AppError('ORDER_NOT_FOUND', 'Order not found', undefined, 404);
  if (['CANCELLED', 'REFUNDED', 'DELIVERED'].includes(order.status)) {
    throw new AppError('ORDER_INVALID_TRANSITION', `Cannot add a shipment to a ${order.status} order`);
  }
  const shipment = await db.shipment.create({
    data: {
      orderId: input.orderId,
      carrierName: input.carrierName,
      trackingNumber: input.trackingNumber ?? null,
      trackingUrl: input.trackingUrl ?? null,
    },
  });
  await db.shipmentEvent.create({
    data: {
      shipmentId: shipment.id,
      status: 'PICKED_UP',
      description: `Handed to ${input.carrierName}`,
      actorId,
    },
  });
  return shipment;
}

/**
 * Records the event, then — when its mapped status differs from the order's current status and
 * the actor is allowed to make that move — drives the order state machine via `transition()`,
 * which already owns every side effect (shipment/order `deliveredAt`, notifications, etc.). A
 * disallowed mapping is not an error: the event is still recorded and the order simply stays put.
 */
export async function addShipmentEvent(
  input: { shipmentId: string; status: string; description?: string; location?: string; occurredAt?: string },
  actor: Extract<Actor, { kind: 'staff' }>,
) {
  const shipment = await db.shipment.findUnique({
    where: { id: input.shipmentId },
    select: { id: true, orderId: true },
  });
  if (!shipment) throw new AppError('NOT_FOUND', 'Shipment not found', undefined, 404);

  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
  const event = await db.shipmentEvent.create({
    data: {
      shipmentId: shipment.id,
      status: input.status,
      description: input.description ?? null,
      location: input.location ?? null,
      occurredAt,
      actorId: actor.userId,
    },
  });

  const target = SHIPMENT_EVENT_TO_ORDER_STATUS[input.status] ?? null;
  let orderTransitionedTo: OrderStatus | null = null;
  if (target) {
    const order = await db.order.findUniqueOrThrow({
      where: { id: shipment.orderId },
      select: { status: true, fulfilmentType: true, payments: { select: { method: true, status: true } } },
    });
    if (order.status !== target) {
      const hasCodPayment = order.payments.some((p) => p.method === 'COD');
      const check = canTransition(
        { status: order.status, fulfilmentType: order.fulfilmentType, hasCodPayment },
        target,
        actor,
      );
      if (check.ok) {
        await transition({
          orderId: shipment.orderId,
          to: target,
          actor,
          note: `Shipment event ${input.status}`,
        });
        orderTransitionedTo = target;
      }
    }
  }
  return { event, orderTransitionedTo };
}

export async function setSerials(input: { orderItemId: string; serialNumbers: string[] }) {
  const item = await db.orderItem.findUnique({
    where: { id: input.orderItemId },
    select: { id: true, quantity: true, sku: true },
  });
  if (!item) throw new AppError('NOT_FOUND', 'Order item not found', undefined, 404);
  if (input.serialNumbers.length !== item.quantity) {
    throw new AppError(
      'SERIALS_COUNT_MISMATCH',
      `Expected ${item.quantity} serial number(s) for ${item.sku}, received ${input.serialNumbers.length}`,
      { expected: item.quantity, received: input.serialNumbers.length },
    );
  }
  return db.orderItem.update({ where: { id: item.id }, data: { serialNumbers: input.serialNumbers } });
}

export async function addInternalNote(orderId: string, note: string, actorId: string) {
  const order = await db.order.findUnique({ where: { id: orderId }, select: { internalNotes: true } });
  if (!order) throw new AppError('ORDER_NOT_FOUND', 'Order not found', undefined, 404);
  const author = await db.user.findUnique({ where: { id: actorId }, select: { name: true, email: true } });
  const stamp = `[${new Date().toISOString()}] ${author?.name ?? author?.email ?? 'staff'}: ${note}`;
  const internalNotes = order.internalNotes ? `${order.internalNotes}\n${stamp}` : stamp;
  await db.order.update({ where: { id: orderId }, data: { internalNotes } });
  return { internalNotes };
}
