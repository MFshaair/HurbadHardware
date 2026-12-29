import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { db } from '@/lib/db';
import { adminSetProductStatus, adminUpsertProduct } from '@/features/catalog/admin-actions';
import type { AdminProductInput } from '@/features/catalog/schemas';

/**
 * truncateAll() wipes Category/Attribute/AttributeSet/* every test (they are not in truncate.ts's
 * KEEP list — only CountryConfig/ExchangeRate/PaymentMethodConfig/Warehouse/DeliveryZone survive),
 * and the shared createProduct() factory's own category never has an attributeSetId. Build a
 * fresh category with a real, single-required-attribute set here so the "ACTIVE requires its
 * category's required attributes" behaviour has something real to exercise.
 */
async function makeCategoryWithRequiredAttribute(): Promise<{
  categoryId: string;
  attributeId: string;
  optionId: string;
}> {
  const n = Math.random().toString(36).slice(2, 8);
  const attribute = await db.attribute.create({ data: { key: `spec-${n}`, type: 'SELECT' } });
  const option = await db.attributeOption.create({ data: { attributeId: attribute.id, value: 'value-a' } });
  const attributeSet = await db.attributeSet.create({ data: { name: `Set ${n}` } });
  await db.attributeSetItem.create({
    data: { attributeSetId: attributeSet.id, attributeId: attribute.id, isRequired: true },
  });
  const category = await db.category.create({
    data: { slug: `cat-${n}`, path: `cat-${n}`, depth: 0, attributeSetId: attributeSet.id },
  });
  return { categoryId: category.id, attributeId: attribute.id, optionId: option.id };
}

function productInputFor(categoryId: string): AdminProductInput {
  return {
    slug: 'test-phone-x',
    sku: 'TP-X',
    name: 'Test Phone X',
    brandId: null,
    categoryId,
    status: 'DRAFT',
    isFeatured: false,
    warrantyMonths: 12,
    hasOfficialWarranty: true,
    keywords: 'phone test',
    translations: [
      {
        locale: 'en',
        name: 'Test Phone X',
        shortDescription: 'A phone',
        description: '# Specs',
        metaTitle: 'Test Phone X',
        metaDescription: 'Buy Test Phone X',
      },
      {
        locale: 'so',
        name: 'Taleefanka Test X',
        shortDescription: 'Taleefan',
        description: '# Sifooyin',
        metaTitle: 'Taleefanka Test X',
        metaDescription: 'Iibso Taleefanka Test X',
      },
    ],
    optionAxes: [
      {
        key: 'storage',
        label: { en: 'Storage', so: 'Kaydka' },
        values: [
          { value: '128gb', label: { en: '128 GB', so: '128 GB' } },
          { value: '256gb', label: { en: '256 GB', so: '256 GB' } },
        ],
      },
    ],
    variants: [
      {
        sku: 'TP-X-128',
        options: [{ key: 'storage', value: '128gb' }],
        priceUsdCents: 29900,
        compareAtUsdCents: 34900,
        costUsdCents: 21000,
        barcode: null,
        weightGrams: 190,
        isDefault: true,
        isActive: true,
        position: 0,
        lowStockThreshold: 3,
      },
      {
        sku: 'TP-X-256',
        options: [{ key: 'storage', value: '256gb' }],
        priceUsdCents: 34900,
        compareAtUsdCents: null,
        costUsdCents: 25000,
        barcode: null,
        weightGrams: 190,
        isDefault: false,
        isActive: true,
        position: 1,
        lowStockThreshold: 3,
      },
    ],
    media: [],
    attributeValues: [],
  };
}

async function baseInput(): Promise<AdminProductInput> {
  const { categoryId } = await makeCategoryWithRequiredAttribute();
  return productInputFor(categoryId);
}

/** A second adminUpsertProduct call must carry each variant's real id (matched by sku), or the
 * service treats every id-less variant as a brand-new one and collides on the unique sku. */
async function withExistingVariantIds(
  productId: string,
  input: AdminProductInput,
): Promise<AdminProductInput> {
  const existing = await db.productVariant.findMany({ where: { productId } });
  const idBySku = new Map(existing.map((v) => [v.sku, v.id]));
  return { ...input, id: productId, variants: input.variants.map((v) => ({ ...v, id: idBySku.get(v.sku) })) };
}

describe('adminUpsertProduct', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('creates the aggregate and round-trips on update', async () => {
    const input = await baseInput();
    const created = await callAs('MANAGER', adminUpsertProduct, input);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const p = await db.product.findUniqueOrThrow({
      where: { id: created.data.id },
      include: { translations: true, variants: { orderBy: { position: 'asc' } } },
    });
    expect(p.slug).toBe('test-phone-x');
    expect(p.translations.map((t) => t.locale).sort()).toEqual(['en', 'so']);
    expect(p.variants.map((v) => v.sku)).toEqual(['TP-X-128', 'TP-X-256']);
    expect(p.variants[0]?.optionsKey).toBe('storage=128gb');
    expect(p.variants[0]?.isDefault).toBe(true);

    const update: AdminProductInput = {
      ...input,
      id: created.data.id,
      optionAxes: [
        {
          key: 'storage',
          label: { en: 'Storage', so: 'Kaydka' },
          values: [
            { value: '128gb', label: { en: '128 GB', so: '128 GB' } },
            { value: '512gb', label: { en: '512 GB', so: '512 GB' } },
          ],
        },
      ],
      variants: [
        {
          id: p.variants[0]?.id,
          sku: 'TP-X-128',
          options: [{ key: 'storage', value: '128gb' }],
          priceUsdCents: 27900,
          compareAtUsdCents: 34900,
          costUsdCents: 21000,
          barcode: null,
          weightGrams: 190,
          isDefault: true,
          isActive: true,
          position: 0,
          lowStockThreshold: 5,
        },
        {
          sku: 'TP-X-512',
          options: [{ key: 'storage', value: '512gb' }],
          priceUsdCents: 39900,
          compareAtUsdCents: null,
          costUsdCents: 29000,
          barcode: null,
          weightGrams: 195,
          isDefault: false,
          isActive: true,
          position: 1,
          lowStockThreshold: 3,
        },
      ],
    };
    expect((await callAs('MANAGER', adminUpsertProduct, update)).ok).toBe(true);
    const after = await db.product.findUniqueOrThrow({
      where: { id: created.data.id },
      include: { variants: { orderBy: { position: 'asc' } } },
    });
    expect(after.variants.map((v) => v.sku)).toEqual(['TP-X-128', 'TP-X-512']);
    expect(after.variants[0]?.priceUsdCents).toBe(27900);
    expect(after.variants[0]?.lowStockThreshold).toBe(5);
  });

  it('writes CREATE then UPDATE audit rows with before and after', async () => {
    const input = await baseInput();
    const created = await callAs('MANAGER', adminUpsertProduct, input);
    if (!created.ok) throw new Error('create failed');
    const update = await withExistingVariantIds(created.data.id, { ...input, name: 'Test Phone X Pro' });
    const updated = await callAs('MANAGER', adminUpsertProduct, update);
    expect(updated.ok).toBe(true);
    const logs = await db.auditLog.findMany({
      where: { entityType: 'Product', entityId: created.data.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs).toHaveLength(2);
    expect(logs[0]?.before).toBeNull();
    expect((logs[1]?.before as { name: string }).name).toBe('Test Phone X');
    expect((logs[1]?.after as { name: string }).name).toBe('Test Phone X Pro');
  });

  it('rejects STAFF, two default variants, and ACTIVE without required attributes', async () => {
    const input = await baseInput();
    const denied = await callAs('STAFF', adminUpsertProduct, input);
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe('FORBIDDEN');

    const bad = await callAs('MANAGER', adminUpsertProduct, {
      ...input,
      variants: input.variants.map((v) => ({ ...v, isDefault: true })),
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe('VALIDATION_ERROR');

    const active = await callAs('MANAGER', adminUpsertProduct, {
      ...input,
      status: 'ACTIVE',
      attributeValues: [],
    });
    expect(active.ok).toBe(false);
    if (!active.ok) expect(active.error.code).toBe('VALIDATION_ERROR');
  });

  it('records slug history when the slug changes while unpublished and locks it after publishing', async () => {
    const input = await baseInput();
    const created = await callAs('MANAGER', adminUpsertProduct, input);
    if (!created.ok) throw new Error('create failed');
    const renamed = await withExistingVariantIds(created.data.id, { ...input, slug: 'test-phone-x2' });
    expect((await callAs('MANAGER', adminUpsertProduct, renamed)).ok).toBe(true);
    const history = await db.productSlugHistory.findMany({ where: { productId: created.data.id } });
    expect(history.map((h) => h.oldSlug)).toEqual(['test-phone-x']);

    await db.product.update({ where: { id: created.data.id }, data: { publishedAt: new Date() } });
    const relocked = await withExistingVariantIds(created.data.id, { ...input, slug: 'test-phone-x3' });
    const locked = await callAs('MANAGER', adminUpsertProduct, relocked);
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.error.code).toBe('VALIDATION_ERROR');
  });

  it('adminSetProductStatus publishes and stamps publishedAt', async () => {
    const { categoryId, attributeId, optionId } = await makeCategoryWithRequiredAttribute();
    const input = productInputFor(categoryId);
    const created = await callAs('MANAGER', adminUpsertProduct, input);
    if (!created.ok) throw new Error('create failed');

    await db.productAttributeValue.create({ data: { productId: created.data.id, attributeId, optionId } });

    expect(
      (await callAs('MANAGER', adminSetProductStatus, { productId: created.data.id, status: 'ACTIVE' })).ok,
    ).toBe(true);
    const p = await db.product.findUniqueOrThrow({ where: { id: created.data.id } });
    expect(p.status).toBe('ACTIVE');
    expect(p.publishedAt).not.toBeNull();
  });
});
