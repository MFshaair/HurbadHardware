import type { CouponType, Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { skipTake } from '@/features/admin/table-params';
import type { AdminListCouponsInput } from './schemas';

export interface AdminCouponRowDTO {
  id: string;
  code: string;
  type: CouponType;
  value: string;
  minSubtotalUsdCents: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  redemptionCount: number;
  globalLimit: number | null;
  perUserLimit: number | null;
  scope: string;
}

function describeValue(c: {
  type: CouponType;
  valueBps: number | null;
  valueUsdCents: number | null;
}): string {
  if (c.type === 'PERCENT') return `${((c.valueBps ?? 0) / 100).toFixed(2)}%`;
  if (c.type === 'FIXED') return `$${((c.valueUsdCents ?? 0) / 100).toFixed(2)}`;
  return 'Free shipping';
}

export async function listAdminCoupons(
  p: AdminListCouponsInput,
): Promise<{ items: AdminCouponRowDTO[]; total: number }> {
  const where: Prisma.CouponWhereInput = {
    ...(p.q ? { code: { contains: p.q.toUpperCase() } } : {}),
    ...(p.active ? { isActive: p.active === '1' } : {}),
  };
  const [rows, total] = await Promise.all([
    db.coupon.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...skipTake(p.page),
      include: { _count: { select: { categories: true, brands: true, products: true } } },
    }),
    db.coupon.count({ where }),
  ]);
  return {
    items: rows.map((c): AdminCouponRowDTO => ({
      id: c.id,
      code: c.code,
      type: c.type,
      value: describeValue(c),
      minSubtotalUsdCents: c.minSubtotalUsdCents,
      startsAt: c.startsAt?.toISOString() ?? null,
      endsAt: c.endsAt?.toISOString() ?? null,
      isActive: c.isActive,
      redemptionCount: c.redemptionCount,
      globalLimit: c.globalLimit,
      perUserLimit: c.perUserLimit,
      scope:
        c._count.categories + c._count.brands + c._count.products === 0
          ? 'Entire catalog'
          : `${c._count.categories} cat · ${c._count.brands} brand · ${c._count.products} product`,
    })),
    total,
  };
}

export async function getAdminCoupon(id: string) {
  const c = await db.coupon.findUnique({
    where: { id },
    include: {
      categories: { select: { id: true } },
      brands: { select: { id: true } },
      products: { select: { id: true } },
    },
  });
  if (!c) return null;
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
    startsAt: c.startsAt?.toISOString() ?? null,
    endsAt: c.endsAt?.toISOString() ?? null,
    isActive: c.isActive,
    categoryIds: c.categories.map((x) => x.id),
    brandIds: c.brands.map((x) => x.id),
    productIds: c.products.map((x) => x.id),
  };
}

export async function getCouponScopeOptions() {
  const [categories, brands, products] = await Promise.all([
    db.category.findMany({
      where: { isActive: true },
      orderBy: { path: 'asc' },
      select: { id: true, path: true },
    }),
    db.brand.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
    db.product.findMany({
      where: { deletedAt: null, status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      take: 500,
      select: { id: true, name: true, sku: true },
    }),
  ]);
  return {
    categories: categories.map((c) => ({ id: c.id, label: c.path })),
    brands: brands.map((b) => ({ id: b.id, label: b.name })),
    products: products.map((p) => ({ id: p.id, label: `${p.name} (${p.sku})` })),
  };
}
