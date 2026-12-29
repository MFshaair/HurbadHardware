import { Prisma, type ProductStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { getStorage } from '@/lib/providers';
import { PAGE_SIZE, skipTake } from '@/features/admin/table-params';

export interface AdminProductRowDTO {
  id: string;
  name: string;
  sku: string;
  slug: string;
  imageUrl: string | null;
  brand: string | null;
  categoryPath: string;
  status: ProductStatus;
  priceUsdCents: number | null;
  stock: number;
  ratingAvg: number;
  ratingCount: number;
  updatedAt: string;
}

const ORDER_BY: Record<string, Prisma.ProductOrderByWithRelationInput> = {
  name: { name: 'asc' },
  updatedAt: { updatedAt: 'desc' },
  rating: { ratingAvg: 'desc' },
  sales: { salesCount: 'desc' },
};

export async function listAdminProducts(p: {
  q?: string;
  status?: ProductStatus;
  categoryId?: string;
  brandId?: string;
  lowStock?: boolean;
  sort: { key: string; dir: 'asc' | 'desc' } | null;
  page: number;
}): Promise<{ items: AdminProductRowDTO[]; total: number }> {
  const where: Prisma.ProductWhereInput = {
    deletedAt: null,
    ...(p.status ? { status: p.status } : {}),
    ...(p.categoryId ? { categoryId: p.categoryId } : {}),
    ...(p.brandId ? { brandId: p.brandId } : {}),
    ...(p.q
      ? {
          OR: [
            { name: { contains: p.q, mode: 'insensitive' } },
            { sku: { contains: p.q, mode: 'insensitive' } },
            { variants: { some: { sku: { contains: p.q, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  };

  // Sorting by price needs the min active variant price, which Prisma cannot express — do that page in raw SQL.
  let pageIds: string[] | null = null;
  if (p.sort?.key === 'price') {
    const dir = p.sort.dir === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const { skip, take } = skipTake(p.page);
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT p."id"
      FROM "Product" p
      JOIN LATERAL (SELECT MIN(v."priceUsdCents") AS price FROM "ProductVariant" v WHERE v."productId" = p."id" AND v."isActive") pv ON TRUE
      WHERE p."deletedAt" IS NULL
      ORDER BY pv.price ${dir}
      LIMIT ${take} OFFSET ${skip}
    `;
    pageIds = rows.map((r) => r.id);
  }

  const select = {
    id: true,
    name: true,
    sku: true,
    slug: true,
    status: true,
    ratingAvg: true,
    ratingCount: true,
    updatedAt: true,
    brand: { select: { name: true } },
    category: { select: { path: true } },
    media: { orderBy: { position: 'asc' as const }, take: 1, select: { key: true } },
    variants: {
      select: {
        priceUsdCents: true,
        isDefault: true,
        isActive: true,
        lowStockThreshold: true,
        inventory: { select: { onHand: true } },
        reservations: { where: { status: 'ACTIVE' as const }, select: { quantity: true } },
      },
    },
  } satisfies Prisma.ProductSelect;

  const [rows, total] = await Promise.all([
    pageIds
      ? db.product.findMany({ where: { id: { in: pageIds } }, select })
      : db.product.findMany({
          where,
          orderBy: (p.sort && ORDER_BY[p.sort.key]) ?? { updatedAt: 'desc' },
          ...skipTake(p.page),
          select,
        }),
    db.product.count({ where }),
  ]);

  const ordered = pageIds ? [...rows].sort((a, b) => pageIds.indexOf(a.id) - pageIds.indexOf(b.id)) : rows;
  const storage = getStorage();

  const enriched = ordered.map((r) => {
    const defaultVariant = r.variants.find((v) => v.isDefault) ?? r.variants[0] ?? null;
    const stock = r.variants.reduce((sum, v) => {
      const onHand = v.inventory.reduce((s, l) => s + l.onHand, 0);
      const reserved = v.reservations.reduce((s, x) => s + x.quantity, 0);
      return sum + Math.max(0, onHand - reserved);
    }, 0);
    const threshold = r.variants.reduce((max, v) => Math.max(max, v.lowStockThreshold), 0);
    const firstMedia = r.media[0];
    const row: AdminProductRowDTO = {
      id: r.id,
      name: r.name,
      sku: r.sku,
      slug: r.slug,
      imageUrl: firstMedia ? storage.publicUrl(firstMedia.key) : null,
      brand: r.brand?.name ?? null,
      categoryPath: r.category.path,
      status: r.status,
      priceUsdCents: defaultVariant?.priceUsdCents ?? null,
      stock,
      ratingAvg: Number(r.ratingAvg),
      ratingCount: r.ratingCount,
      updatedAt: r.updatedAt.toISOString(),
    };
    return { row, isLow: stock <= threshold };
  });

  const filtered = p.lowStock ? enriched.filter((i) => i.isLow) : enriched;
  return { items: filtered.map((i) => i.row), total: p.lowStock ? filtered.length : total };
}

export interface AttributeSetDef {
  id: string;
  name: string;
  attributes: {
    groupName: string;
    isRequired: boolean;
    attribute: {
      id: string;
      key: string;
      type: 'TEXT' | 'SELECT' | 'MULTI' | 'NUMBER' | 'BOOLEAN';
      unit: string | null;
      translations: { label: string }[];
      options: { id: string; value: string; translations: { label: string }[] }[];
    };
  }[];
}

export type AdminProductEditorDTO = NonNullable<Awaited<ReturnType<typeof getAdminProduct>>>;

export async function getAdminProduct(productId: string) {
  const p = await db.product.findFirst({
    where: { id: productId, deletedAt: null },
    include: {
      translations: true,
      variants: {
        orderBy: { position: 'asc' },
        include: { inventory: { include: { warehouse: { select: { code: true, name: true } } } } },
      },
      media: { orderBy: { position: 'asc' } },
      attributeValues: true,
      promotions: { orderBy: { startsAt: 'desc' } },
      category: { select: { id: true, path: true, attributeSetId: true } },
    },
  });
  if (!p) return null;
  const storage = getStorage();
  return {
    id: p.id,
    slug: p.slug,
    sku: p.sku,
    name: p.name,
    brandId: p.brandId,
    categoryId: p.categoryId,
    categoryPath: p.category.path,
    attributeSetId: p.category.attributeSetId,
    status: p.status,
    isFeatured: p.isFeatured,
    warrantyMonths: p.warrantyMonths,
    hasOfficialWarranty: p.hasOfficialWarranty,
    keywords: p.keywords,
    publishedAt: p.publishedAt?.toISOString() ?? null,
    translations: p.translations.map((t) => ({
      locale: t.locale,
      name: t.name,
      shortDescription: t.shortDescription ?? '',
      description: t.description ?? '',
      metaTitle: t.metaTitle ?? '',
      metaDescription: t.metaDescription ?? '',
    })),
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      options: v.options as { key: string; value: string; label: { en: string; so: string } }[],
      priceUsdCents: v.priceUsdCents,
      compareAtUsdCents: v.compareAtUsdCents,
      costUsdCents: v.costUsdCents,
      barcode: v.barcode,
      weightGrams: v.weightGrams,
      isDefault: v.isDefault,
      isActive: v.isActive,
      position: v.position,
      lowStockThreshold: v.lowStockThreshold,
      stock: v.inventory.map((l) => ({
        warehouseCode: l.warehouse.code,
        warehouseName: l.warehouse.name,
        onHand: l.onHand,
      })),
    })),
    media: p.media.map((m) => ({
      id: m.id,
      key: m.key,
      publicUrl: storage.publicUrl(m.key),
      alt: m.alt,
      position: m.position,
      variantId: m.variantId,
      blurDataUrl: m.blurDataUrl,
    })),
    attributeValues: p.attributeValues.map((a) => ({
      attributeId: a.attributeId,
      optionId: a.optionId,
      valueText: a.valueText,
      valueNumber: a.valueNumber ? Number(a.valueNumber) : null,
      valueBool: a.valueBool,
    })),
    promotions: p.promotions.map((pr) => ({
      id: pr.id,
      name: pr.name,
      variantId: pr.variantId,
      promotionPriceUsdCents: pr.promotionPriceUsdCents,
      startsAt: pr.startsAt.toISOString(),
      endsAt: pr.endsAt.toISOString(),
      status: pr.status,
      badgeText: pr.badgeText,
    })),
  };
}

export async function getProductEditorRefs(): Promise<{
  categories: { id: string; path: string; depth: number; attributeSetId: string | null }[];
  brands: { id: string; name: string }[];
  attributeSets: AttributeSetDef[];
}> {
  const [categories, brands, attributeSets] = await Promise.all([
    db.category.findMany({
      where: { isActive: true },
      orderBy: { path: 'asc' },
      select: { id: true, path: true, depth: true, attributeSetId: true },
    }),
    db.brand.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
    db.attributeSet.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        attributes: {
          orderBy: [{ groupName: 'asc' }, { position: 'asc' }],
          select: {
            groupName: true,
            isRequired: true,
            attribute: {
              select: {
                id: true,
                key: true,
                type: true,
                unit: true,
                translations: { where: { locale: 'en' }, select: { label: true } },
                options: {
                  orderBy: { position: 'asc' },
                  select: {
                    id: true,
                    value: true,
                    translations: { where: { locale: 'en' }, select: { label: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
  ]);
  return { categories, brands, attributeSets: attributeSets };
}

export async function listAttributeSets(): Promise<{ id: string; name: string }[]> {
  return db.attributeSet.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } });
}

export interface AdminCategoryNode {
  id: string;
  slug: string;
  path: string;
  depth: number;
  position: number;
  parentId: string | null;
  nameEn: string;
  nameSo: string;
  isActive: boolean;
  attributeSetId: string | null;
  iconName: string | null;
  imageKey: string | null;
  productCount: number;
  children: AdminCategoryNode[];
}

export async function listAdminCategories(): Promise<AdminCategoryNode[]> {
  const rows = await db.category.findMany({
    orderBy: [{ depth: 'asc' }, { position: 'asc' }, { path: 'asc' }],
    include: { translations: true, _count: { select: { products: true } } },
  });
  const byId = new Map<string, AdminCategoryNode>();
  for (const r of rows) {
    byId.set(r.id, {
      id: r.id,
      slug: r.slug,
      path: r.path,
      depth: r.depth,
      position: r.position,
      parentId: r.parentId,
      nameEn: r.translations.find((t) => t.locale === 'en')?.name ?? r.slug,
      nameSo: r.translations.find((t) => t.locale === 'so')?.name ?? r.slug,
      isActive: r.isActive,
      attributeSetId: r.attributeSetId,
      iconName: r.iconName,
      imageKey: r.imageKey,
      productCount: r._count.products,
      children: [],
    });
  }
  const roots: AdminCategoryNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export interface AdminBrandRowDTO {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  isFeatured: boolean;
  isActive: boolean;
  productCount: number;
}

export async function listAdminBrands(p: {
  q?: string;
  page: number;
}): Promise<{ items: AdminBrandRowDTO[]; total: number }> {
  const where = p.q ? { name: { contains: p.q, mode: 'insensitive' as const } } : {};
  const [rows, total] = await Promise.all([
    db.brand.findMany({
      where,
      orderBy: { name: 'asc' },
      ...skipTake(p.page),
      include: { _count: { select: { products: true } } },
    }),
    db.brand.count({ where }),
  ]);
  const storage = getStorage();
  return {
    items: rows.map((b) => ({
      id: b.id,
      slug: b.slug,
      name: b.name,
      logoUrl: b.logoKey ? storage.publicUrl(b.logoKey) : null,
      isFeatured: b.isFeatured,
      isActive: b.isActive,
      productCount: b._count.products,
    })),
    total,
  };
}

export async function getAdminBrand(id: string) {
  const b = await db.brand.findUnique({ where: { id } });
  if (!b) return null;
  return {
    id: b.id,
    slug: b.slug,
    name: b.name,
    logoKey: b.logoKey,
    logoUrl: b.logoKey ? getStorage().publicUrl(b.logoKey) : null,
    description: b.description,
    websiteUrl: b.websiteUrl,
    isFeatured: b.isFeatured,
    isActive: b.isActive,
  };
}

export interface AdminAttributeDTO {
  id: string;
  key: string;
  type: 'TEXT' | 'SELECT' | 'MULTI' | 'NUMBER' | 'BOOLEAN';
  unit: string | null;
  isFilterable: boolean;
  isComparable: boolean;
  position: number;
  label: { en: string; so: string };
  options: { id: string; value: string; position: number; label: { en: string; so: string } }[];
}

function pairToLabel(rows: { locale: 'en' | 'so'; label: string }[]): { en: string; so: string } {
  return {
    en: rows.find((r) => r.locale === 'en')?.label ?? '',
    so: rows.find((r) => r.locale === 'so')?.label ?? '',
  };
}

export async function listAdminAttributes(): Promise<AdminAttributeDTO[]> {
  const rows = await db.attribute.findMany({
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
    include: {
      translations: true,
      options: { orderBy: { position: 'asc' }, include: { translations: true } },
    },
  });
  return rows.map((a) => ({
    id: a.id,
    key: a.key,
    type: a.type,
    unit: a.unit,
    isFilterable: a.isFilterable,
    isComparable: a.isComparable,
    position: a.position,
    label: pairToLabel(a.translations),
    options: a.options.map((o) => ({
      id: o.id,
      value: o.value,
      position: o.position,
      label: pairToLabel(o.translations),
    })),
  }));
}

export interface AdminAttributeSetDTO {
  id: string;
  name: string;
  items: {
    attributeId: string;
    attributeKey: string;
    groupName: string;
    position: number;
    isRequired: boolean;
  }[];
  categoryCount: number;
}

export async function listAdminAttributeSets(): Promise<AdminAttributeSetDTO[]> {
  const rows = await db.attributeSet.findMany({
    orderBy: { name: 'asc' },
    include: {
      attributes: {
        orderBy: [{ groupName: 'asc' }, { position: 'asc' }],
        include: { attribute: { select: { key: true } } },
      },
      _count: { select: { categories: true } },
    },
  });
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    categoryCount: s._count.categories,
    items: s.attributes.map((i) => ({
      attributeId: i.attributeId,
      attributeKey: i.attribute.key,
      groupName: i.groupName,
      position: i.position,
      isRequired: i.isRequired,
    })),
  }));
}

export { PAGE_SIZE };
