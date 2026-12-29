import { Prisma } from '@prisma/client';
import type { CheckoutSession, CountryCode, CurrencyCode, Locale } from '@prisma/client';
import type { z } from 'zod';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { verifyHuman } from '@/lib/human';
import { convertUsdCents } from '@/lib/money';
import { buildCartDTO, loadCartAggregate } from '@/features/cart';
import { getRates } from '@/features/currency';
import { getBalance, getLoyaltySettings, maxRedeemablePoints } from '@/features/loyalty';
import { createOrder } from '@/features/orders';
import {
  assertMethodAvailable,
  assertPayerPhoneForMethod,
  listAvailablePaymentMethods,
  resolveChargeCurrency,
  startPayment,
  type StartPaymentResult,
} from '@/features/payments';
import type {
  saveCheckoutContactSchema,
  saveCheckoutDeliverySchema,
  saveCheckoutPaymentSchema,
} from './schemas';
import type {
  AddressDTO,
  AddressInput,
  CheckoutSessionDTO,
  CheckoutStateDTO,
  PickupDTO,
  ZoneDTO,
} from './dto';

export interface CheckoutContext {
  userId: string | null;
  cartToken: string;
  locale: Locale;
  currency: CurrencyCode;
  country: CountryCode;
}

export async function loadOrCreateSession(cartId: string): Promise<CheckoutSession> {
  const existing = await db.checkoutSession.findUnique({ where: { cartId } });
  if (existing) return existing;
  return db.checkoutSession.create({ data: { cartId } });
}

function toZoneDTO(
  z: {
    id: string;
    city: string;
    nameEn: string;
    nameSo: string;
    feeUsdCents: number;
    freeShippingThresholdUsdCents: number | null;
    codEnabled: boolean;
    etaMinDays: number;
    etaMaxDays: number;
  },
  locale: Locale,
): ZoneDTO {
  return {
    id: z.id,
    city: z.city,
    name: locale === 'so' ? z.nameSo : z.nameEn,
    feeUsdCents: z.feeUsdCents,
    freeShippingThresholdUsdCents: z.freeShippingThresholdUsdCents,
    codEnabled: z.codEnabled,
    etaMinDays: z.etaMinDays,
    etaMaxDays: z.etaMaxDays,
  };
}

export function sessionAddress(session: CheckoutSession): AddressInput | null {
  return session.addressJson === null ? null : (session.addressJson as unknown as AddressInput);
}

/** CartDTO totals are in display currency; availability and loyalty caps are in USD cents. */
function cartTotalUsdCents(cart: { totals: { usdCents?: number; total: { amount: number } } }): number {
  return cart.totals.usdCents ?? cart.totals.total.amount;
}
function cartSubtotalAfterCouponUsdCents(cart: {
  totals: {
    subtotalUsdCents?: number;
    discountUsdCents?: number;
    subtotal: { amount: number };
    discount: { amount: number };
  };
}): number {
  const subtotal = cart.totals.subtotalUsdCents ?? cart.totals.subtotal.amount;
  const discount = cart.totals.discountUsdCents ?? cart.totals.discount.amount;
  return subtotal - discount;
}

/** Phase 6: the AI assistant's get_delivery_info tool needs this standalone (no cart/session). */
export async function listDeliveryZones(country: CountryCode, locale: Locale = 'en'): Promise<ZoneDTO[]> {
  const zones = await db.deliveryZone.findMany({
    where: { country, isActive: true },
    orderBy: { city: 'asc' },
  });
  return zones.map((z) => toZoneDTO(z, locale));
}

/** 04 §6 getCheckoutState. Pure read: the only write is creating the session row on first entry. */
export async function getCheckoutState(ctx: CheckoutContext): Promise<CheckoutStateDTO> {
  const cart = await loadCartAggregate({ userId: ctx.userId, cartToken: ctx.cartToken });
  if (!cart || cart.items.length === 0)
    throw new AppError('CART_EMPTY', 'Your cart is empty', undefined, 409);

  const session = await loadOrCreateSession(cart.id);

  const [zoneRows, pickupRows, addressRows] = await Promise.all([
    db.deliveryZone.findMany({ where: { country: ctx.country, isActive: true }, orderBy: { city: 'asc' } }),
    db.warehouse.findMany({
      where: { country: ctx.country, isActive: true, isPickupLocation: true },
      orderBy: { code: 'asc' },
    }),
    ctx.userId
      ? db.address.findMany({
          where: { userId: ctx.userId },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        })
      : Promise.resolve([]),
  ]);

  const zone =
    session.deliveryZoneId === null ? null : (zoneRows.find((z) => z.id === session.deliveryZoneId) ?? null);
  const cartDTO = await buildCartDTO(cart, {
    locale: ctx.locale,
    currency: ctx.currency,
    country: ctx.country,
    loyaltyPointsToRedeem: session.loyaltyPointsToRedeem,
    shipping:
      session.fulfilmentType === 'PICKUP'
        ? { fulfilmentType: 'PICKUP' }
        : zone
          ? {
              fulfilmentType: 'DELIVERY',
              zone: {
                feeUsdCents: zone.feeUsdCents,
                freeShippingThresholdUsdCents: zone.freeShippingThresholdUsdCents,
              },
            }
          : undefined,
  });

  const codEnabled = zone?.codEnabled ?? false;
  const paymentMethods = await listAvailablePaymentMethods({
    country: ctx.country,
    displayCurrency: ctx.currency,
    totalUsdCents: cartTotalUsdCents(cartDTO),
    fulfilmentType: session.fulfilmentType,
    codEnabled,
    locale: ctx.locale,
  });

  const selected =
    session.paymentMethod === null
      ? null
      : (paymentMethods.find((m) => m.method === session.paymentMethod) ?? null);
  const chargeCurrency =
    selected?.chargeCurrency ??
    resolveChargeCurrency({ method: 'CARD', currencies: ['USD', 'KES', 'UGX', 'ETB'] }, ctx.currency);

  const rates = await getRates();
  const chargeTotal =
    selected === null
      ? null
      : chargeCurrency === 'USD'
        ? { amount: cartTotalUsdCents(cartDTO), currency: 'USD' as const }
        : convertUsdCents(cartTotalUsdCents(cartDTO), rates[chargeCurrency], chargeCurrency);

  let loyalty = { balance: 0, maxRedeemable: 0 };
  if (ctx.userId) {
    const [balance, settings] = await Promise.all([getBalance(ctx.userId), getLoyaltySettings()]);
    loyalty = {
      balance,
      maxRedeemable: maxRedeemablePoints({
        balance,
        subtotalAfterCouponUsdCents: cartSubtotalAfterCouponUsdCents(cartDTO),
        maxRedeemBps: settings.maxRedeemBps,
      }),
    };
  }

  const sessionDTO: CheckoutSessionDTO = {
    step: session.step as 1 | 2 | 3 | 4,
    contactName: session.contactName,
    contactPhone: session.contactPhone,
    contactEmail: session.contactEmail,
    whatsappOptIn: session.whatsappOptIn,
    fulfilmentType: session.fulfilmentType,
    address: sessionAddress(session),
    pickupWarehouseId: session.pickupWarehouseId,
    deliveryZoneId: session.deliveryZoneId,
    paymentMethod: session.paymentMethod,
    loyaltyPointsToRedeem: session.loyaltyPointsToRedeem,
    notes: session.notes,
    chargeCurrency,
    chargeTotal,
  };

  return {
    session: sessionDTO,
    cart: cartDTO,
    addresses: addressRows.map(toAddressDTO),
    zones: zoneRows.map((z) => toZoneDTO(z, ctx.locale)),
    pickupLocations: pickupRows.map<PickupDTO>((w) => ({
      id: w.id,
      code: w.code,
      name: w.name,
      city: w.city,
      address: w.pickupAddress,
      hours: w.pickupHours,
    })),
    paymentMethods,
    loyalty,
  };
}

function toAddressDTO(a: {
  id: string;
  label: string | null;
  fullName: string;
  phone: string;
  country: CountryCode;
  city: string;
  district: string | null;
  street: string | null;
  landmark: string | null;
  directions: string | null;
  isDefault: boolean;
}): AddressDTO {
  return {
    id: a.id,
    label: a.label,
    fullName: a.fullName,
    phone: a.phone,
    country: a.country,
    city: a.city,
    district: a.district,
    street: a.street,
    landmark: a.landmark,
    directions: a.directions,
    isDefault: a.isDefault,
  };
}

async function cartAndSession(ctx: CheckoutContext) {
  const cart = await loadCartAggregate({ userId: ctx.userId, cartToken: ctx.cartToken });
  if (!cart || cart.items.length === 0)
    throw new AppError('CART_EMPTY', 'Your cart is empty', undefined, 409);
  const session = await loadOrCreateSession(cart.id);
  return { cart, session };
}

const atLeast = (current: number, step: number): number => Math.max(current, step);

export async function saveContact(
  ctx: CheckoutContext,
  input: z.infer<typeof saveCheckoutContactSchema>,
): Promise<CheckoutStateDTO> {
  const { cart, session } = await cartAndSession(ctx);
  await db.checkoutSession.update({
    where: { id: session.id },
    data: {
      contactName: input.name,
      contactPhone: input.phone,
      contactEmail: input.email ?? null,
      whatsappOptIn: input.whatsappOptIn,
      step: atLeast(session.step, 2),
    },
  });
  // K5: an identified cart can receive the abandonment reminder.
  await db.cart.update({
    where: { id: cart.id },
    data: { contactPhone: input.phone, contactEmail: input.email ?? null, lastActivityAt: new Date() },
  });
  if (ctx.userId)
    await db.user.update({ where: { id: ctx.userId }, data: { whatsappOptIn: input.whatsappOptIn } });
  return getCheckoutState(ctx);
}

export async function saveDelivery(
  ctx: CheckoutContext,
  input: z.infer<typeof saveCheckoutDeliverySchema>,
): Promise<CheckoutStateDTO> {
  const { cart, session } = await cartAndSession(ctx);

  if (input.fulfilmentType === 'PICKUP') {
    const warehouse = await db.warehouse.findFirst({
      where: { id: input.pickupWarehouseId, isActive: true, isPickupLocation: true, country: ctx.country },
    });
    if (!warehouse)
      throw new AppError(
        'PICKUP_UNAVAILABLE',
        'This pickup location is not available',
        { pickupWarehouseId: input.pickupWarehouseId },
        409,
      );
    await db.checkoutSession.update({
      where: { id: session.id },
      data: {
        fulfilmentType: 'PICKUP',
        pickupWarehouseId: warehouse.id,
        deliveryZoneId: null,
        addressJson: Prisma.DbNull,
        step: atLeast(session.step, 3),
      },
    });
    return clearUnavailableMethodAndRead(ctx, session.id);
  }

  let address: AddressInput;
  if (input.addressId !== undefined) {
    if (!ctx.userId)
      throw new AppError('NOT_FOUND', 'Address not found', { addressId: input.addressId }, 404);
    const row = await db.address.findFirst({ where: { id: input.addressId, userId: ctx.userId } });
    if (!row) throw new AppError('NOT_FOUND', 'Address not found', { addressId: input.addressId }, 404); // IDOR: never 403
    address = {
      fullName: row.fullName,
      phone: row.phone,
      country: row.country,
      city: row.city,
      district: row.district,
      street: row.street,
      landmark: row.landmark,
      directions: row.directions,
    };
  } else {
    address = input.address as AddressInput;
  }
  if (address.country !== ctx.country)
    throw new AppError(
      'ADDRESS_INVALID',
      'Address country must match the checkout country',
      { country: address.country },
      400,
    );

  const zone = await db.deliveryZone.findFirst({
    where: { country: ctx.country, city: address.city, isActive: true },
  });
  if (!zone)
    throw new AppError(
      'DELIVERY_ZONE_UNAVAILABLE',
      'We do not deliver to this city yet',
      { city: address.city },
      409,
    );

  if (address.saveToAddressBook === true && ctx.userId) {
    const existing = await db.address.count({ where: { userId: ctx.userId } });
    await db.address.create({
      data: {
        userId: ctx.userId,
        fullName: address.fullName,
        phone: address.phone,
        country: address.country,
        city: address.city,
        district: address.district,
        street: address.street,
        landmark: address.landmark,
        directions: address.directions,
        isDefault: existing === 0,
      },
    });
  }

  const { saveToAddressBook: _drop, ...snapshot } = address;
  await db.checkoutSession.update({
    where: { id: session.id },
    data: {
      fulfilmentType: 'DELIVERY',
      pickupWarehouseId: null,
      deliveryZoneId: zone.id,
      addressJson: snapshot,
      step: atLeast(session.step, 3),
    },
  });
  await db.cart.update({ where: { id: cart.id }, data: { lastActivityAt: new Date() } });
  return clearUnavailableMethodAndRead(ctx, session.id);
}

/** After a fulfilment change the previously chosen method may no longer be offered. */
async function clearUnavailableMethodAndRead(
  ctx: CheckoutContext,
  sessionId: string,
): Promise<CheckoutStateDTO> {
  const state = await getCheckoutState(ctx);
  const chosen = state.session.paymentMethod;
  if (chosen !== null && !state.paymentMethods.some((m) => m.method === chosen)) {
    await db.checkoutSession.update({ where: { id: sessionId }, data: { paymentMethod: null } });
    return getCheckoutState(ctx);
  }
  return state;
}

export async function savePayment(
  ctx: CheckoutContext,
  input: z.infer<typeof saveCheckoutPaymentSchema>,
): Promise<CheckoutStateDTO> {
  const { session } = await cartAndSession(ctx);
  const current = await getCheckoutState(ctx);

  await assertMethodAvailable({
    method: input.paymentMethod,
    country: ctx.country,
    displayCurrency: ctx.currency,
    totalUsdCents: current.cart.totals.usdCents ?? current.cart.totals.total.amount,
    fulfilmentType: current.session.fulfilmentType,
    codEnabled: current.zones.find((z) => z.id === current.session.deliveryZoneId)?.codEnabled ?? false,
    locale: ctx.locale,
  });

  const requested = input.loyaltyPointsToRedeem ?? 0;
  if (requested > 0) {
    if (requested > current.loyalty.balance) {
      throw new AppError(
        'LOYALTY_INSUFFICIENT',
        'You do not have that many points',
        { balance: current.loyalty.balance, requested },
        400,
      );
    }
    if (requested > current.loyalty.maxRedeemable) {
      throw new AppError(
        'LOYALTY_EXCEEDS_CAP',
        'Points redemption is capped for this order',
        { maxRedeemable: current.loyalty.maxRedeemable, requested },
        400,
      );
    }
  }

  await db.checkoutSession.update({
    where: { id: session.id },
    data: {
      paymentMethod: input.paymentMethod,
      loyaltyPointsToRedeem: requested,
      notes: input.notes ?? null,
      step: atLeast(session.step, 4),
    },
  });
  return getCheckoutState(ctx);
}

export interface PlaceOrderResult {
  orderId: string;
  orderNumber: string;
  payment: StartPaymentResult;
}

/** 04 §6 placeOrder: validate, create the order (reservations + redemptions), then start the payment. */
export async function placeOrder(
  ctx: CheckoutContext,
  input: { payerPhone?: string },
  requestIp: string,
): Promise<PlaceOrderResult> {
  // RECONCILIATION I6: BotID verification is invisible and server-side, with no client token.
  await verifyHuman({ ip: requestIp });

  const { cart, session } = await cartAndSession(ctx);
  if (session.contactName === null || session.contactPhone === null) {
    throw new AppError('VALIDATION_ERROR', 'Complete the contact step first', { step: 1 }, 400);
  }
  if (session.paymentMethod === null) {
    throw new AppError('VALIDATION_ERROR', 'Choose a payment method first', { step: 3 }, 400);
  }
  if (
    session.fulfilmentType === 'DELIVERY' &&
    (session.deliveryZoneId === null || session.addressJson === null)
  ) {
    throw new AppError('VALIDATION_ERROR', 'Complete the delivery step first', { step: 2 }, 400);
  }
  if (session.fulfilmentType === 'PICKUP' && session.pickupWarehouseId === null) {
    throw new AppError('VALIDATION_ERROR', 'Choose a pickup location first', { step: 2 }, 400);
  }

  const state = await getCheckoutState(ctx);
  const method = state.paymentMethods.find((m) => m.method === session.paymentMethod);
  if (!method)
    throw new AppError(
      'PAYMENT_METHOD_UNAVAILABLE',
      'The chosen payment method is no longer available',
      { method: session.paymentMethod },
      409,
    );

  // Fail fast on a bad payer phone: better here than after the order exists.
  assertPayerPhoneForMethod(session.paymentMethod, input.payerPhone);

  let fulfilment: Parameters<typeof createOrder>[0]['fulfilment'];
  if (session.fulfilmentType === 'PICKUP') {
    const warehouseId = session.pickupWarehouseId;
    if (warehouseId === null)
      throw new AppError('VALIDATION_ERROR', 'Choose a pickup location first', { step: 2 }, 400);
    fulfilment = { type: 'PICKUP', warehouseId };
  } else {
    const zoneId = session.deliveryZoneId;
    const addr = sessionAddress(session);
    if (zoneId === null || addr === null)
      throw new AppError('VALIDATION_ERROR', 'Complete the delivery step first', { step: 2 }, 400);
    fulfilment = {
      type: 'DELIVERY',
      zoneId,
      address: {
        fullName: addr.fullName,
        phone: addr.phone,
        country: addr.country,
        city: addr.city,
        district: addr.district,
        street: addr.street,
        landmark: addr.landmark,
        directions: addr.directions,
      },
    };
  }

  const created = await createOrder({
    cartId: cart.id,
    identity: { userId: ctx.userId, cartToken: ctx.cartToken },
    locale: ctx.locale,
    country: ctx.country,
    currency: method.chargeCurrency,
    paymentMethod: session.paymentMethod,
    contact: {
      name: session.contactName,
      phone: session.contactPhone,
      email: session.contactEmail,
      whatsappOptIn: session.whatsappOptIn,
    },
    fulfilment,
    loyaltyPointsToRedeem: session.loyaltyPointsToRedeem,
    customerNotes: session.notes,
  });

  const payment = await startPayment({
    orderId: created.orderId,
    method: session.paymentMethod,
    payerPhone: input.payerPhone,
    locale: ctx.locale,
    access: { userId: ctx.userId, role: null, cartToken: ctx.cartToken },
  });

  return { orderId: created.orderId, orderNumber: created.orderNumber, payment };
}
