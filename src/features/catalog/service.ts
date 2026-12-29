import { Prisma, type ProductStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { buildOptionsKey } from './mappers';
import type { AdminProductInput } from './schemas';

/** Required attributes of the category's attribute set must be present before a product may be ACTIVE (09 §2.2 tab 5). */
async function assertRequiredAttributes(
  tx: Prisma.TransactionClient,
  categoryId: string,
  productId: string | null,
  provided: AdminProductInput['attributeValues'],
): Promise<void> {
  const category = await tx.category.findUnique({
    where: { id: categoryId },
    select: { attributeSetId: true },
  });
  if (!category?.attributeSetId) return;
  const required = await tx.attributeSetItem.findMany({
    where: { attributeSetId: category.attributeSetId, isRequired: true },
    select: { attributeId: true },
  });
  const providedIds = new Set(provided.map((a) => a.attributeId));
  if (productId && provided.length === 0) {
    for (const e of await tx.productAttributeValue.findMany({
      where: { productId },
      select: { attributeId: true },
    })) {
      providedIds.add(e.attributeId);
    }
  }
  const missing = required.filter((r) => !providedIds.has(r.attributeId)).map((r) => r.attributeId);
  if (missing.length > 0) {
    throw new AppError('VALIDATION_ERROR', 'Required specifications are missing for this category', {
      fieldErrors: {
        attributeValues: missing.map((id) => `Attribute ${id} is required before the product can be Active`),
      },
    });
  }
}

/**
 * Single nested upsert of the whole product aggregate (09-admin.md §2.2), in one transaction:
 * product row, translations, variants (create/update/delete-or-deactivate), media metadata
 * (never touches blurDataUrl) and a full replace of attribute values.
 */
export async function adminUpsertProduct(
  input: AdminProductInput,
): Promise<{ id: string; slug: string; before: unknown; after: unknown }> {
  return db.$transaction(async (tx) => {
    const existing = input.id
      ? await tx.product.findUnique({
          where: { id: input.id },
          include: { translations: true, variants: true, media: true, attributeValues: true },
        })
      : null;
    if (input.id && !existing) throw new AppError('NOT_FOUND', 'Product not found', undefined, 404);

    if (input.status === 'ACTIVE') {
      await assertRequiredAttributes(tx, input.categoryId, existing?.id ?? null, input.attributeValues);
    }

    // The slug is editable while unpublished; a rename writes ProductSlugHistory. After publishing it is locked (09 §2.2).
    if (existing && existing.slug !== input.slug) {
      if (existing.publishedAt) {
        throw new AppError('VALIDATION_ERROR', 'The slug is locked after publishing', {
          fieldErrors: { slug: ['Slug cannot change after publishing'] },
        });
      }
      await tx.productSlugHistory.create({ data: { oldSlug: existing.slug, productId: existing.id } });
    }

    const scalar = {
      slug: input.slug,
      sku: input.sku,
      name: input.name,
      brandId: input.brandId,
      categoryId: input.categoryId,
      status: input.status,
      isFeatured: input.isFeatured,
      warrantyMonths: input.warrantyMonths,
      hasOfficialWarranty: input.hasOfficialWarranty,
      keywords: input.keywords,
      publishedAt:
        input.status === 'ACTIVE' ? (existing?.publishedAt ?? new Date()) : (existing?.publishedAt ?? null),
    } satisfies Prisma.ProductUncheckedCreateInput;

    const product = existing
      ? await tx.product.update({ where: { id: existing.id }, data: scalar })
      : await tx.product.create({ data: scalar });

    for (const t of input.translations) {
      const data = {
        name: t.name,
        shortDescription: t.shortDescription ?? null,
        description: t.description ?? null,
        metaTitle: t.metaTitle ?? null,
        metaDescription: t.metaDescription ?? null,
      };
      await tx.productTranslation.upsert({
        where: { productId_locale: { productId: product.id, locale: t.locale } },
        create: { productId: product.id, locale: t.locale, ...data },
        update: data,
      });
    }

    // Variants: labels come from the axis definition so `options` JSON is self-describing for the storefront.
    const axisByKey = new Map(input.optionAxes.map((a) => [a.key, a]));
    const keptVariantIds: string[] = [];
    for (const v of input.variants) {
      const options = v.options.map((o) => {
        const axis = axisByKey.get(o.key);
        return {
          key: o.key,
          value: o.value,
          label: axis?.values.find((x) => x.value === o.value)?.label ?? { en: o.value, so: o.value },
        };
      });
      const data = {
        productId: product.id,
        sku: v.sku,
        options: options as unknown as Prisma.InputJsonValue,
        optionsKey: buildOptionsKey(v.options),
        priceUsdCents: v.priceUsdCents,
        compareAtUsdCents: v.compareAtUsdCents ?? null,
        costUsdCents: v.costUsdCents ?? null,
        barcode: v.barcode ?? null,
        weightGrams: v.weightGrams ?? null,
        isDefault: v.isDefault,
        isActive: v.isActive,
        position: v.position,
        lowStockThreshold: v.lowStockThreshold,
      } satisfies Prisma.ProductVariantUncheckedCreateInput;
      const saved = v.id
        ? await tx.productVariant.update({ where: { id: v.id }, data })
        : await tx.productVariant.create({ data });
      keptVariantIds.push(saved.id);
    }
    // Variants removed in the editor are deleted only when nothing references them; otherwise deactivated.
    for (const v of (existing?.variants ?? []).filter((x) => !keptVariantIds.includes(x.id))) {
      const referenced = await tx.orderItem.count({ where: { variantId: v.id } });
      if (referenced > 0)
        await tx.productVariant.update({ where: { id: v.id }, data: { isActive: false, isDefault: false } });
      else await tx.productVariant.delete({ where: { id: v.id } });
    }

    // Media rows are created by completeUpload; here we only persist alt text, position and variant assignment.
    for (const m of input.media) {
      if (!m.id) continue;
      await tx.productMedia.update({
        where: { id: m.id },
        data: { alt: m.alt ?? null, position: m.position, variantId: m.variantId ?? null },
      });
    }
    const keptMediaIds = input.media.map((m) => m.id).filter((id): id is string => !!id);
    await tx.productMedia.deleteMany({
      where: { productId: product.id, id: { notIn: keptMediaIds.length > 0 ? keptMediaIds : ['__none__'] } },
    });

    // Attribute values: full replace. The composite unique includes optionId, so MULTI becomes one row per option.
    await tx.productAttributeValue.deleteMany({ where: { productId: product.id } });
    for (const a of input.attributeValues) {
      for (const optionId of a.optionIds?.length ? a.optionIds : [null]) {
        await tx.productAttributeValue.create({
          data: {
            productId: product.id,
            attributeId: a.attributeId,
            optionId,
            valueText: a.valueText ?? null,
            valueNumber: a.valueNumber != null ? new Prisma.Decimal(a.valueNumber) : null,
            valueBool: a.valueBool ?? null,
          },
        });
      }
    }

    const after = await tx.product.findUniqueOrThrow({
      where: { id: product.id },
      include: { translations: true, variants: true, media: true, attributeValues: true },
    });
    return { id: product.id, slug: product.slug, before: existing, after };
  });
}

export async function setProductStatus(
  productId: string,
  status: ProductStatus,
): Promise<{
  before: NonNullable<Awaited<ReturnType<typeof db.product.findUnique>>>;
  after: Awaited<ReturnType<typeof db.product.update>>;
}> {
  const before = await db.product.findUnique({ where: { id: productId } });
  if (!before) throw new AppError('NOT_FOUND', 'Product not found', undefined, 404);
  if (status === 'ACTIVE')
    await db.$transaction(async (tx) => assertRequiredAttributes(tx, before.categoryId, productId, []));
  const after = await db.product.update({
    where: { id: productId },
    data: {
      status,
      publishedAt: status === 'ACTIVE' ? (before.publishedAt ?? new Date()) : before.publishedAt,
    },
  });
  return { before, after };
}

export async function archiveProduct(
  productId: string,
): Promise<{
  before: NonNullable<Awaited<ReturnType<typeof db.product.findUnique>>>;
  after: Awaited<ReturnType<typeof db.product.update>>;
}> {
  const before = await db.product.findUnique({ where: { id: productId } });
  if (!before) throw new AppError('NOT_FOUND', 'Product not found', undefined, 404);
  const after = await db.product.update({
    where: { id: productId },
    data: { status: 'ARCHIVED', deletedAt: new Date() },
  });
  return { before, after };
}
