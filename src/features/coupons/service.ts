import type { Prisma } from '@prisma/client';
import { db, type DbClient } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { PricingCouponInput } from '@/features/pricing';
import { validateCouponRules, type CouponLike, type CouponLineInput } from './rules';
import type { UpsertCouponInput } from './schemas';

const COUPON_INCLUDE = {
  categories: { select: { id: true } },
  brands: { select: { id: true } },
  products: { select: { id: true } },
} satisfies Prisma.CouponInclude;

export type CouponWithRelations = Prisma.CouponGetPayload<{ include: typeof COUPON_INCLUDE }>;

export function normaliseCode(code: string): string {
  return code.trim().toUpperCase();
}

export async function findCouponByCode(code: string, client: DbClient = db): Promise<CouponWithRelations> {
  const normalised = normaliseCode(code);
  const coupon = await client.coupon.findUnique({ where: { code: normalised }, include: COUPON_INCLUDE });
  if (!coupon) throw new AppError('COUPON_NOT_FOUND', `No coupon ${normalised}`, { code: normalised }, 404);
  return coupon;
}

export function toCouponInput(c: CouponWithRelations): CouponLike {
  return {
    id: c.id,
    code: c.code,
    type: c.type,
    valueBps: c.valueBps,
    valueUsdCents: c.valueUsdCents,
    maxDiscountUsdCents: c.maxDiscountUsdCents,
    minSubtotalUsdCents: c.minSubtotalUsdCents,
    firstOrderOnly: c.firstOrderOnly,
    perUserLimit: c.perUserLimit,
    globalLimit: c.globalLimit,
    redemptionCount: c.redemptionCount,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    isActive: c.isActive,
    categoryIds: c.categories.map((x) => x.id),
    brandIds: c.brands.map((x) => x.id),
    productIds: c.products.map((x) => x.id),
  };
}

export async function countUserRedemptions(
  couponId: string,
  userId: string,
  client: DbClient = db,
): Promise<number> {
  return client.couponRedemption.count({ where: { couponId, userId } });
}

/** A user "has orders" for firstOrderOnly purposes if any non-cancelled order exists. */
export async function userHasOrders(userId: string, client: DbClient = db): Promise<boolean> {
  const n = await client.order.count({ where: { userId, status: { not: 'CANCELLED' } } });
  return n > 0;
}

export async function validateCoupon(input: {
  coupon: CouponWithRelations;
  lines: readonly CouponLineInput[];
  userId: string | null;
  now?: Date;
  db?: DbClient;
}): Promise<PricingCouponInput> {
  const client = input.db ?? db;
  const now = input.now ?? new Date();
  const like = toCouponInput(input.coupon);
  const userOrderCount =
    input.userId !== null && like.firstOrderOnly ? ((await userHasOrders(input.userId, client)) ? 1 : 0) : 0;
  const userRedemptionCount =
    input.userId !== null && like.perUserLimit !== null
      ? await countUserRedemptions(like.id, input.userId, client)
      : 0;
  return validateCouponRules({
    coupon: like,
    lines: input.lines,
    userId: input.userId,
    userOrderCount,
    userRedemptionCount,
    now,
  });
}

/**
 * 03 §1: `UPDATE ... WHERE redemptionCount < globalLimit`; 0 rows affected → COUPON_LIMIT_REACHED.
 * Must run inside the order-creation transaction so the increment and the CouponRedemption row commit together.
 */
export async function reserveRedemption(tx: Prisma.TransactionClient, couponId: string): Promise<void> {
  const rows = await tx.$executeRaw`
    UPDATE "Coupon"
       SET "redemptionCount" = "redemptionCount" + 1, "updatedAt" = NOW()
     WHERE "id" = ${couponId}
       AND ("globalLimit" IS NULL OR "redemptionCount" < "globalLimit")`;
  if (rows === 0) throw new AppError('COUPON_LIMIT_REACHED', 'Coupon fully redeemed', { couponId });
}

export async function releaseRedemption(tx: Prisma.TransactionClient, couponId: string): Promise<void> {
  await tx.$executeRaw`
    UPDATE "Coupon"
       SET "redemptionCount" = GREATEST(0, "redemptionCount" - 1), "updatedAt" = NOW()
     WHERE "id" = ${couponId}`;
}

export async function upsertCoupon(input: UpsertCouponInput) {
  const before = input.id
    ? await db.coupon.findUnique({
        where: { id: input.id },
        include: { categories: true, brands: true, products: true },
      })
    : null;
  if (input.id && !before) throw new AppError('NOT_FOUND', 'Coupon not found', undefined, 404);

  const scalarData = {
    code: input.code,
    type: input.type,
    valueBps: input.type === 'PERCENT' ? input.valueBps : null,
    valueUsdCents: input.type === 'FIXED' ? input.valueUsdCents : null,
    maxDiscountUsdCents: input.type === 'PERCENT' ? input.maxDiscountUsdCents : null,
    minSubtotalUsdCents: input.minSubtotalUsdCents,
    firstOrderOnly: input.firstOrderOnly,
    perUserLimit: input.perUserLimit,
    globalLimit: input.globalLimit,
    startsAt: input.startsAt ? new Date(input.startsAt) : null,
    endsAt: input.endsAt ? new Date(input.endsAt) : null,
    isActive: input.isActive,
  };
  // Prisma's implicit many-to-many relations don't accept `set` on create (there's nothing to
  // replace yet) — only `update` does. `connect` is the create-time equivalent.
  const after = before
    ? await db.coupon.update({
        where: { id: before.id },
        data: {
          ...scalarData,
          categories: { set: input.categoryIds.map((id) => ({ id })) },
          brands: { set: input.brandIds.map((id) => ({ id })) },
          products: { set: input.productIds.map((id) => ({ id })) },
        },
        include: { categories: true, brands: true, products: true },
      })
    : await db.coupon.create({
        data: {
          ...scalarData,
          categories: { connect: input.categoryIds.map((id) => ({ id })) },
          brands: { connect: input.brandIds.map((id) => ({ id })) },
          products: { connect: input.productIds.map((id) => ({ id })) },
        },
        include: { categories: true, brands: true, products: true },
      });
  return { before, after };
}

export async function setCouponActive(couponId: string, isActive: boolean) {
  const before = await db.coupon.findUnique({ where: { id: couponId }, select: { isActive: true } });
  if (!before) throw new AppError('NOT_FOUND', 'Coupon not found', undefined, 404);
  await db.coupon.update({ where: { id: couponId }, data: { isActive } });
  return { before: before.isActive, after: isActive };
}
