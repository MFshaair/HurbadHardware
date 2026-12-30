import type { PromotionStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { skipTake } from '@/features/admin/table-params';
import type { AdminListPromotionsInput, UpsertPromotionInput } from './promotions-schemas';

/** Window rule from 01-product-spec.md §4.4: `startsAt <= now < endsAt`. A DISABLED promotion stays disabled. */
export function computePromotionStatus(
  p: { startsAt: Date; endsAt: Date; status: PromotionStatus },
  now: Date,
): PromotionStatus {
  if (p.status === 'DISABLED') return 'DISABLED';
  if (now < p.startsAt) return 'SCHEDULED';
  if (now >= p.endsAt) return 'ENDED';
  return 'ACTIVE';
}

export async function upsertPromotion(input: UpsertPromotionInput) {
  const before = input.id ? await db.promotion.findUnique({ where: { id: input.id } }) : null;
  if (input.id && !before) throw new AppError('NOT_FOUND', 'Promotion not found', undefined, 404);

  // The promotion price must undercut every variant it covers, otherwise the storefront would
  // show a "discount" that is not one.
  const variants = input.variantId
    ? await db.productVariant.findMany({
        where: { id: input.variantId },
        select: { id: true, sku: true, priceUsdCents: true, productId: true },
      })
    : await db.productVariant.findMany({
        where: { productId: input.productId ?? '', isActive: true },
        select: { id: true, sku: true, priceUsdCents: true, productId: true },
      });
  if (variants.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'No active variants found for this promotion', {
      fieldErrors: { productId: ['No active variants'] },
    });
  }
  const tooHigh = variants.filter((v) => input.promotionPriceUsdCents >= v.priceUsdCents);
  if (tooHigh.length > 0) {
    throw new AppError('VALIDATION_ERROR', 'The promotion price must be below every covered variant price', {
      fieldErrors: {
        promotionPriceUsdCents: tooHigh.map((v) => `${v.sku} is priced at ${v.priceUsdCents} cents`),
      },
    });
  }

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  const data = {
    name: input.name,
    productId: input.productId,
    variantId: input.variantId,
    promotionPriceUsdCents: input.promotionPriceUsdCents,
    startsAt,
    endsAt,
    badgeText: input.badgeText,
    status: computePromotionStatus({ startsAt, endsAt, status: before?.status ?? 'SCHEDULED' }, new Date()),
  };
  const after = before
    ? await db.promotion.update({ where: { id: before.id }, data })
    : await db.promotion.create({ data });
  const productId = input.productId ?? variants[0]?.productId ?? null;
  return { before, after, productId };
}

export async function setPromotionStatus(promotionId: string, status: PromotionStatus) {
  const before = await db.promotion.findUnique({
    where: { id: promotionId },
    select: { status: true, productId: true, variantId: true },
  });
  if (!before) throw new AppError('NOT_FOUND', 'Promotion not found', undefined, 404);
  const after = await db.promotion.update({ where: { id: promotionId }, data: { status } });
  const productId =
    before.productId ??
    (before.variantId
      ? ((
          await db.productVariant.findUnique({ where: { id: before.variantId }, select: { productId: true } })
        )?.productId ?? null)
      : null);
  return { before: before.status, after: after.status, productId };
}

export interface AdminPromotionRowDTO {
  id: string;
  name: string;
  target: string;
  productId: string | null;
  promotionPriceUsdCents: number;
  startsAt: string;
  endsAt: string;
  status: PromotionStatus;
  effectiveStatus: PromotionStatus;
  badgeText: string | null;
}

export async function listAdminPromotions(
  p: AdminListPromotionsInput,
): Promise<{ items: AdminPromotionRowDTO[]; total: number }> {
  const where = {
    ...(p.status ? { status: p.status } : {}),
    ...(p.q ? { name: { contains: p.q, mode: 'insensitive' as const } } : {}),
  };
  const [rows, total] = await Promise.all([
    db.promotion.findMany({
      where,
      orderBy: { startsAt: 'desc' },
      ...skipTake(p.page),
      include: {
        product: { select: { id: true, name: true } },
        variant: { select: { sku: true, productId: true } },
      },
    }),
    db.promotion.count({ where }),
  ]);
  const now = new Date();
  return {
    items: rows.map((r): AdminPromotionRowDTO => ({
      id: r.id,
      name: r.name,
      target: r.variant ? `Variant ${r.variant.sku}` : r.product ? r.product.name : '—',
      productId: r.productId ?? r.variant?.productId ?? null,
      promotionPriceUsdCents: r.promotionPriceUsdCents,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      status: r.status,
      effectiveStatus: computePromotionStatus(r, now),
      badgeText: r.badgeText,
    })),
    total,
  };
}

export async function getPromotionTargets() {
  const [products, variants] = await Promise.all([
    db.product.findMany({
      where: { deletedAt: null },
      orderBy: { name: 'asc' },
      take: 500,
      select: { id: true, name: true, sku: true },
    }),
    db.productVariant.findMany({
      where: { isActive: true },
      orderBy: { sku: 'asc' },
      take: 1000,
      select: { id: true, sku: true, productId: true, priceUsdCents: true },
    }),
  ]);
  return {
    products: products.map((p) => ({ id: p.id, label: `${p.name} (${p.sku})` })),
    variants: variants.map((v) => ({
      id: v.id,
      productId: v.productId,
      label: `${v.sku} — $${(v.priceUsdCents / 100).toFixed(2)}`,
    })),
  };
}

export async function getAdminPromotion(id: string) {
  const r = await db.promotion.findUnique({ where: { id } });
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    productId: r.productId,
    variantId: r.variantId,
    promotionPriceUsdCents: r.promotionPriceUsdCents,
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt.toISOString(),
    badgeText: r.badgeText,
    status: r.status,
  };
}
