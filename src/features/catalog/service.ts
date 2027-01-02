import { Prisma, type Category, type ProductStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { buildOptionsKey } from './mappers';
import type {
  AdminProductInput,
  UpsertAttributeInput,
  UpsertAttributeSetInput,
  UpsertBrandInput,
  UpsertCategoryInput,
} from './schemas';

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
      if (!v.id) {
        // A brand-new variant needs a zero-stock InventoryLevel row per active warehouse: the
        // admin inventory list reads from InventoryLevel (not ProductVariant), so without this a
        // just-created variant can never be selected there for its first stock receipt.
        const warehouses = await tx.warehouse.findMany({ where: { isActive: true }, select: { id: true } });
        await tx.inventoryLevel.createMany({
          data: warehouses.map((w) => ({ variantId: saved.id, warehouseId: w.id, onHand: 0 })),
          skipDuplicates: true,
        });
      }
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

export async function archiveProduct(productId: string): Promise<{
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

const MAX_CATEGORY_DEPTH = 2; // 0..2 = three levels (03-data-model.md Category.depth)

/** Recomputes `path` and `depth` for every descendant of `rootId`. Returns how many rows were rewritten. */
async function rewriteSubtree(
  tx: Prisma.TransactionClient,
  rootId: string,
  rootPath: string,
  rootDepth: number,
): Promise<number> {
  const children = await tx.category.findMany({
    where: { parentId: rootId },
    select: { id: true, slug: true },
  });
  let count = 0;
  for (const child of children) {
    const path = `${rootPath}/${child.slug}`;
    const depth = rootDepth + 1;
    if (depth > MAX_CATEGORY_DEPTH) {
      throw new AppError('VALIDATION_ERROR', 'This move would push descendants past the three-level limit', {
        fieldErrors: { parentId: ['Maximum depth is 3 levels'] },
      });
    }
    await tx.category.update({ where: { id: child.id }, data: { path, depth } });
    count += 1 + (await rewriteSubtree(tx, child.id, path, depth));
  }
  return count;
}

export async function upsertCategory(
  input: UpsertCategoryInput,
): Promise<{ before: Category | null; after: Category }> {
  return db.$transaction(async (tx) => {
    const before = input.id ? await tx.category.findUnique({ where: { id: input.id } }) : null;
    if (input.id && !before) throw new AppError('NOT_FOUND', 'Category not found', undefined, 404);

    const parent = input.parentId
      ? await tx.category.findUnique({
          where: { id: input.parentId },
          select: { id: true, path: true, depth: true },
        })
      : null;
    if (input.parentId && !parent) {
      throw new AppError('VALIDATION_ERROR', 'Parent category not found', {
        fieldErrors: { parentId: ['Unknown parent'] },
      });
    }
    const depth = parent ? parent.depth + 1 : 0;
    if (depth > MAX_CATEGORY_DEPTH) {
      throw new AppError('VALIDATION_ERROR', 'Categories may be at most three levels deep', {
        fieldErrors: { parentId: ['Maximum depth is 3 levels'] },
      });
    }
    const path = parent ? `${parent.path}/${input.slug}` : input.slug;

    const data = {
      slug: input.slug,
      parentId: input.parentId,
      path,
      depth,
      position: input.position,
      imageKey: input.imageKey,
      iconName: input.iconName,
      isActive: input.isActive,
      attributeSetId: input.attributeSetId,
    };
    const after = before
      ? await tx.category.update({ where: { id: before.id }, data })
      : await tx.category.create({ data });

    for (const t of input.translations) {
      const payload = {
        name: t.name,
        description: t.description ?? null,
        metaTitle: t.metaTitle ?? null,
        metaDescription: t.metaDescription ?? null,
      };
      await tx.categoryTranslation.upsert({
        where: { categoryId_locale: { categoryId: after.id, locale: t.locale } },
        create: { categoryId: after.id, locale: t.locale, ...payload },
        update: payload,
      });
    }

    if (before && before.path !== after.path) await rewriteSubtree(tx, after.id, after.path, after.depth);
    return { before, after };
  });
}

export async function moveCategory(input: {
  categoryId: string;
  parentId: string | null;
  position: number;
}): Promise<{
  before: { parentId: string | null; path: string; position: number };
  after: { parentId: string | null; path: string; position: number };
  rewritten: number;
}> {
  return db.$transaction(async (tx) => {
    const node = await tx.category.findUnique({
      where: { id: input.categoryId },
      select: { id: true, slug: true, parentId: true, path: true, depth: true, position: true },
    });
    if (!node) throw new AppError('NOT_FOUND', 'Category not found', undefined, 404);
    if (input.parentId === node.id) {
      throw new AppError('VALIDATION_ERROR', 'A category cannot be its own parent', {
        fieldErrors: { parentId: ['Cannot be itself'] },
      });
    }

    let parent: { id: string; path: string; depth: number } | null = null;
    if (input.parentId) {
      const found = await tx.category.findUnique({
        where: { id: input.parentId },
        select: { id: true, path: true, depth: true },
      });
      if (!found) {
        throw new AppError('VALIDATION_ERROR', 'Parent category not found', {
          fieldErrors: { parentId: ['Unknown parent'] },
        });
      }
      if (found.path === node.path || found.path.startsWith(`${node.path}/`)) {
        throw new AppError('VALIDATION_ERROR', 'A category cannot be moved under its own descendant', {
          fieldErrors: { parentId: ['Would create a cycle'] },
        });
      }
      parent = found;
    }

    const depth = parent ? parent.depth + 1 : 0;
    if (depth > MAX_CATEGORY_DEPTH) {
      throw new AppError('VALIDATION_ERROR', 'Categories may be at most three levels deep', {
        fieldErrors: { parentId: ['Maximum depth is 3 levels'] },
      });
    }
    const path = parent ? `${parent.path}/${node.slug}` : node.slug;

    const updated = await tx.category.update({
      where: { id: node.id },
      data: { parentId: input.parentId, position: input.position, path, depth },
    });
    const rewritten = await rewriteSubtree(tx, node.id, path, depth);

    return {
      before: { parentId: node.parentId, path: node.path, position: node.position },
      after: { parentId: updated.parentId, path: updated.path, position: updated.position },
      rewritten,
    };
  });
}

export async function upsertBrand(input: UpsertBrandInput) {
  const before = input.id ? await db.brand.findUnique({ where: { id: input.id } }) : null;
  if (input.id && !before) throw new AppError('NOT_FOUND', 'Brand not found', undefined, 404);
  const data = {
    slug: input.slug,
    name: input.name,
    logoKey: input.logoKey,
    description: input.description,
    websiteUrl: input.websiteUrl,
    isFeatured: input.isFeatured,
    isActive: input.isActive,
  };
  const after = before
    ? await db.brand.update({ where: { id: before.id }, data })
    : await db.brand.create({ data });
  return { before, after };
}

export async function upsertAttribute(input: UpsertAttributeInput) {
  return db.$transaction(async (tx) => {
    const before = input.id
      ? await tx.attribute.findUnique({
          where: { id: input.id },
          include: { translations: true, options: { include: { translations: true } } },
        })
      : null;
    if (input.id && !before) throw new AppError('NOT_FOUND', 'Attribute not found', undefined, 404);

    const data = {
      key: input.key,
      type: input.type,
      unit: input.unit,
      isFilterable: input.isFilterable,
      isComparable: input.isComparable,
      position: input.position,
    };
    const attribute = before
      ? await tx.attribute.update({ where: { id: before.id }, data })
      : await tx.attribute.create({ data });

    for (const locale of ['en', 'so'] as const) {
      await tx.attributeTranslation.upsert({
        where: { attributeId_locale: { attributeId: attribute.id, locale } },
        create: { attributeId: attribute.id, locale, label: input.label[locale] },
        update: { label: input.label[locale] },
      });
    }

    const keptOptionIds: string[] = [];
    for (const o of input.options) {
      const option = o.id
        ? await tx.attributeOption.update({
            where: { id: o.id },
            data: { value: o.value, position: o.position },
          })
        : await tx.attributeOption.create({
            data: { attributeId: attribute.id, value: o.value, position: o.position },
          });
      keptOptionIds.push(option.id);
      for (const locale of ['en', 'so'] as const) {
        await tx.attributeOptionTranslation.upsert({
          where: { optionId_locale: { optionId: option.id, locale } },
          create: { optionId: option.id, locale, label: o.label[locale] },
          update: { label: o.label[locale] },
        });
      }
    }
    // Options removed in the editor are only deleted when no product uses them.
    for (const o of (before?.options ?? []).filter((x) => !keptOptionIds.includes(x.id))) {
      const used = await tx.productAttributeValue.count({ where: { optionId: o.id } });
      if (used > 0) {
        throw new AppError(
          'VALIDATION_ERROR',
          `Option "${o.value}" is used by ${used} product(s) and cannot be removed`,
          {
            fieldErrors: { options: [`"${o.value}" is in use`] },
          },
        );
      }
      await tx.attributeOption.delete({ where: { id: o.id } });
    }

    const after = await tx.attribute.findUniqueOrThrow({
      where: { id: attribute.id },
      include: { translations: true, options: { include: { translations: true } } },
    });
    return { before, after };
  });
}

export async function upsertAttributeSet(input: UpsertAttributeSetInput) {
  return db.$transaction(async (tx) => {
    const before = input.id
      ? await tx.attributeSet.findUnique({ where: { id: input.id }, include: { attributes: true } })
      : null;
    if (input.id && !before) throw new AppError('NOT_FOUND', 'Attribute set not found', undefined, 404);

    const set = before
      ? await tx.attributeSet.update({ where: { id: before.id }, data: { name: input.name } })
      : await tx.attributeSet.create({ data: { name: input.name } });
    await tx.attributeSetItem.deleteMany({ where: { attributeSetId: set.id } });
    for (const item of input.items) {
      await tx.attributeSetItem.create({
        data: {
          attributeSetId: set.id,
          attributeId: item.attributeId,
          groupName: item.groupName,
          position: item.position,
          isRequired: item.isRequired,
        },
      });
    }
    const after = await tx.attributeSet.findUniqueOrThrow({
      where: { id: set.id },
      include: { attributes: true },
    });
    return { before, after };
  });
}
