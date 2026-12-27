import type { CountryCode, CurrencyCode, Locale, Prisma } from '@prisma/client';
import { db, type DbClient } from '@/lib/db';
import { logger } from '@/lib/logger';
import { convertUsdCents, type Money } from '@/lib/money';
import { getRate } from '@/features/currency';
import { getAvailableMany, warehouseForCountry } from '@/features/inventory';
import { computeCartTotals } from '@/features/pricing';
import type {
  PricedLine,
  PricingLineInput,
  PricingPromotionInput,
  PricingShippingInput,
} from '@/features/pricing';
import { toCouponInput, validateCoupon, type CouponLineInput } from '@/features/coupons';
import { pickTranslation, toImageDTO, variantLabel } from '@/features/catalog';
import type { ImageDTO, PriceDTO } from '@/features/catalog';
import type { CartIdentity } from './service';
import { findActiveCart } from './service';

export interface CartLineDTO {
  id: string;
  variantId: string;
  productSlug: string;
  name: string;
  variantLabel: string;
  image: ImageDTO | null;
  quantity: number;
  unitPrice: PriceDTO;
  lineTotal: Money;
  availableQty: number;
  priceChanged: boolean;
  stockIssue: 'NONE' | 'REDUCED' | 'OUT';
}

export interface CartTotalsDTO {
  subtotal: Money;
  discount: Money;
  loyaltyDiscount: Money;
  shipping: Money | null;
  tax: Money;
  total: Money;
  currency: CurrencyCode;
  couponCode: string | null;
  loyaltyPointsRedeemed: number;
  freeShippingRemaining: Money | null;
  /** Pre-conversion USD-cent figures (checkout needs these for currency-independent thresholds). */
  usdCents?: number;
  subtotalUsdCents?: number;
  discountUsdCents?: number;
}

export interface CartDTO {
  id: string;
  lines: CartLineDTO[];
  totals: CartTotalsDTO;
  itemCount: number;
  warnings: string[];
}

const CART_INCLUDE = {
  coupon: {
    include: {
      categories: { select: { id: true } },
      brands: { select: { id: true } },
      products: { select: { id: true } },
    },
  },
  items: {
    orderBy: { createdAt: 'asc' },
    include: {
      variant: {
        include: {
          promotions: true,
          media: { orderBy: { position: 'asc' } },
          product: {
            include: {
              promotions: true,
              translations: true,
              category: { select: { id: true, path: true } },
              media: { orderBy: { position: 'asc' } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.CartInclude;

export type CartAggregate = Prisma.CartGetPayload<{ include: typeof CART_INCLUDE }>;

export async function loadCartAggregate(
  identity: CartIdentity,
  client: DbClient = db,
): Promise<CartAggregate | null> {
  const cart = await findActiveCart(identity, client);
  if (!cart) return null;
  return client.cart.findUnique({ where: { id: cart.id }, include: CART_INCLUDE });
}

export function toPricingLines(cart: CartAggregate, _now: Date): PricingLineInput[] {
  return cart.items.map((item) => ({
    lineId: item.id,
    variantId: item.variantId,
    productId: item.variant.productId,
    categoryId: item.variant.product.categoryId,
    categoryPath: item.variant.product.category.path,
    brandId: item.variant.product.brandId,
    quantity: item.quantity,
    priceUsdCents: item.variant.priceUsdCents,
    compareAtUsdCents: item.variant.compareAtUsdCents,
  }));
}

function toPricingPromotions(cart: CartAggregate): PricingPromotionInput[] {
  const out: PricingPromotionInput[] = [];
  for (const item of cart.items) {
    for (const p of [...item.variant.product.promotions, ...item.variant.promotions]) {
      out.push({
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
  return out;
}

export function toCouponLines(cart: CartAggregate, priced: readonly PricedLine[]): CouponLineInput[] {
  const totals = new Map(priced.map((l) => [l.lineId, l.lineTotalUsdCents]));
  return cart.items.map((item) => ({
    lineId: item.id,
    productId: item.variant.productId,
    categoryId: item.variant.product.categoryId,
    categoryPath: item.variant.product.category.path,
    brandId: item.variant.product.brandId,
    lineTotalUsdCents: totals.get(item.id) ?? 0,
  }));
}

export interface BuildCartDTOOptions {
  locale: Locale;
  currency: CurrencyCode;
  country: CountryCode;
  loyaltyPointsToRedeem?: number;
  shipping?: PricingShippingInput;
  now?: Date;
  db?: DbClient;
}

export function emptyCartDTO(currency: CurrencyCode): CartDTO {
  const zero: Money = { amount: 0, currency };
  return {
    id: '',
    lines: [],
    itemCount: 0,
    warnings: [],
    totals: {
      subtotal: zero,
      discount: zero,
      loyaltyDiscount: zero,
      shipping: null,
      tax: zero,
      total: zero,
      currency,
      couponCode: null,
      loyaltyPointsRedeemed: 0,
      freeShippingRemaining: null,
    },
  };
}

/** Cart page has no delivery address yet: use the cheapest active zone of the country as the reference for the free-shipping nudge. */
async function referenceZone(
  country: CountryCode,
  client: DbClient,
): Promise<{ feeUsdCents: number; freeShippingThresholdUsdCents: number | null } | null> {
  return client.deliveryZone.findFirst({
    where: { country, isActive: true },
    orderBy: [{ feeUsdCents: 'asc' }, { city: 'asc' }],
    select: { feeUsdCents: true, freeShippingThresholdUsdCents: true },
  });
}

const DEFAULT_LOYALTY_SETTINGS = { redeemPointsPerUsd: 100, maxRedeemBps: 5000 };

async function loyaltySettings(
  client: DbClient,
): Promise<{ redeemPointsPerUsd: number; maxRedeemBps: number }> {
  const rows = await client.setting.findMany({
    where: { key: { in: ['loyalty.redeemPointsPerUsd', 'loyalty.maxRedeemBps'] } },
  });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const redeemPointsPerUsd = Number(
    byKey.get('loyalty.redeemPointsPerUsd') ?? DEFAULT_LOYALTY_SETTINGS.redeemPointsPerUsd,
  );
  const maxRedeemBps = Number(byKey.get('loyalty.maxRedeemBps') ?? DEFAULT_LOYALTY_SETTINGS.maxRedeemBps);
  return { redeemPointsPerUsd, maxRedeemBps };
}

export async function buildCartDTO(cart: CartAggregate | null, opts: BuildCartDTOOptions): Promise<CartDTO> {
  const client = opts.db ?? db;
  const now = opts.now ?? new Date();
  const currency = opts.currency;
  if (!cart || cart.items.length === 0) return { ...emptyCartDTO(currency), id: cart?.id ?? '' };

  const warnings = new Set<string>();
  const rate = await getRate(currency);
  const toMoney = (usdCents: number): Money => convertUsdCents(usdCents, rate, currency);

  const lines = toPricingLines(cart, now);
  const promotions = toPricingPromotions(cart);

  const { redeemPointsPerUsd, maxRedeemBps } = await loyaltySettings(client);

  // First pass: price lines so coupon eligibility can be measured on real line totals.
  const firstPass = computeCartTotals({
    lines,
    promotions,
    coupon: null,
    loyalty: { pointsToRedeem: 0, redeemPointsPerUsd, maxRedeemBps },
    shipping: { fulfilmentType: 'UNKNOWN', referenceZone: null },
    vatBps: 0,
    currency: { code: 'USD', rate: '1' },
    now,
  });

  let couponInput = null as Awaited<ReturnType<typeof validateCoupon>> | null;
  let couponCode: string | null = null;
  if (cart.coupon) {
    try {
      couponInput = await validateCoupon({
        coupon: cart.coupon,
        lines: toCouponLines(cart, firstPass.lines),
        userId: cart.userId,
        now,
        db: client,
      });
      couponCode = toCouponInput(cart.coupon).code;
    } catch (error) {
      // A coupon that has since expired, been disabled or stopped matching must not break the cart page.
      warnings.add('couponDropped');
      logger.info('cart coupon dropped', { cartId: cart.id, couponId: cart.couponId, error: String(error) });
    }
  }

  const [config, warehouse] = await Promise.all([
    client.countryConfig.findUnique({ where: { country: opts.country }, select: { vatBps: true } }),
    warehouseForCountry(opts.country, client).catch(() => null),
  ]);

  const shipping: PricingShippingInput = opts.shipping ?? {
    fulfilmentType: 'UNKNOWN',
    referenceZone: await referenceZone(opts.country, client),
  };

  const totals = computeCartTotals({
    lines,
    promotions,
    coupon: couponInput,
    loyalty: { pointsToRedeem: opts.loyaltyPointsToRedeem ?? 0, redeemPointsPerUsd, maxRedeemBps },
    shipping,
    vatBps: config?.vatBps ?? 0,
    currency: { code: currency, rate },
    now,
  });

  const availability = warehouse
    ? await getAvailableMany(
        cart.items.map((i) => i.variantId),
        warehouse.id,
        client,
        now,
      )
    : new Map<string, number>();

  const pricedById = new Map(totals.lines.map((l) => [l.lineId, l]));
  const dtoLines: CartLineDTO[] = cart.items.map((item) => {
    const priced = pricedById.get(item.id);
    const unitUsdCents = priced?.unitUsdCents ?? item.variant.priceUsdCents;
    const compareAtUsdCents = priced?.compareAtUsdCents ?? null;
    const availableQty = availability.get(item.variantId) ?? 0;
    const priceChanged = unitUsdCents !== item.unitPriceUsdCentsSeen;
    const stockIssue: CartLineDTO['stockIssue'] =
      availableQty <= 0 ? 'OUT' : availableQty < item.quantity ? 'REDUCED' : 'NONE';
    if (priceChanged) warnings.add('priceChanged');
    if (stockIssue === 'REDUCED') warnings.add('stockReduced');
    if (stockIssue === 'OUT') warnings.add('stockOut');

    const translation = pickTranslation(item.variant.product.translations, opts.locale);
    const name = translation?.name ?? item.variant.product.name;
    const media = item.variant.media[0] ?? item.variant.product.media[0] ?? null;

    return {
      id: item.id,
      variantId: item.variantId,
      productSlug: item.variant.product.slug,
      name,
      variantLabel: variantLabel(item.variant.options, opts.locale),
      image: media ? toImageDTO(media, name) : null,
      quantity: item.quantity,
      unitPrice: {
        price: toMoney(unitUsdCents),
        compareAt: compareAtUsdCents === null ? null : toMoney(compareAtUsdCents),
        usdCents: unitUsdCents,
        promotion: priced?.promotion
          ? { endsAt: priced.promotion.endsAt.toISOString(), badge: priced.promotion.badge }
          : null,
      },
      lineTotal: toMoney(priced?.lineTotalUsdCents ?? unitUsdCents * item.quantity),
      availableQty,
      priceChanged,
      stockIssue,
    };
  });

  return {
    id: cart.id,
    lines: dtoLines,
    itemCount: cart.items.reduce((s, i) => s + i.quantity, 0),
    warnings: [...warnings],
    totals: {
      subtotal: toMoney(totals.subtotalUsdCents),
      discount: toMoney(totals.discountUsdCents),
      loyaltyDiscount: toMoney(totals.loyaltyDiscountUsdCents),
      shipping: totals.shippingUsdCents === null ? null : toMoney(totals.shippingUsdCents),
      tax: toMoney(totals.taxUsdCents),
      total: { amount: totals.totalMinor, currency },
      currency,
      couponCode: totals.couponApplied ? couponCode : null,
      loyaltyPointsRedeemed: totals.loyaltyPointsRedeemed,
      freeShippingRemaining:
        totals.freeShippingRemainingUsdCents === null ? null : toMoney(totals.freeShippingRemainingUsdCents),
      usdCents: totals.totalUsdCents,
      subtotalUsdCents: totals.subtotalUsdCents,
      discountUsdCents: totals.discountUsdCents,
    },
  };
}
