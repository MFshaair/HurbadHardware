import type { CheckoutSession, CountryCode, CurrencyCode, Locale } from '@prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { convertUsdCents } from '@/lib/money';
import { buildCartDTO, loadCartAggregate } from '@/features/cart';
import { getRates } from '@/features/currency';
import { getBalance, getLoyaltySettings, maxRedeemablePoints } from '@/features/loyalty';
import { listAvailablePaymentMethods, resolveChargeCurrency } from '@/features/payments';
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
