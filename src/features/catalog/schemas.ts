import { z } from 'zod';

export const recordProductViewSchema = z.object({
  productId: z.string().min(1).max(40),
});

export const getProductCardsSchema = z.object({
  productIds: z.array(z.string().min(1).max(40)).max(12),
});

export const localeLabel = z.object({
  en: z.string().trim().min(1).max(80),
  so: z.string().trim().min(1).max(80),
});

export const slugField = z
  .string()
  .trim()
  .toLowerCase()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase words separated by hyphens');

export const adminProductInputSchema = z
  .object({
    id: z.cuid2().optional(),
    slug: slugField,
    sku: z.string().trim().min(1).max(60),
    name: z.string().trim().min(1).max(200),
    brandId: z.cuid2().nullable(),
    categoryId: z.cuid2(),
    status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']),
    isFeatured: z.boolean(),
    warrantyMonths: z.number().int().min(0).max(120),
    hasOfficialWarranty: z.boolean(),
    keywords: z.string().trim().max(300).nullable(),
    translations: z
      .array(
        z.object({
          locale: z.enum(['en', 'so']),
          name: z.string().trim().min(1).max(200),
          shortDescription: z.string().trim().max(400).optional(),
          description: z.string().trim().max(20000).optional(),
          metaTitle: z.string().trim().max(70).optional(),
          metaDescription: z.string().trim().max(160).optional(),
        }),
      )
      .length(2, 'Both English and Somali translations are required'),
    optionAxes: z
      .array(
        z.object({
          key: z
            .string()
            .trim()
            .max(30)
            .regex(/^[a-z0-9_]+$/),
          label: localeLabel,
          values: z
            .array(
              z.object({
                value: z
                  .string()
                  .trim()
                  .max(40)
                  .regex(/^[a-z0-9-]+$/),
                label: localeLabel,
              }),
            )
            .min(1)
            .max(30),
        }),
      )
      .max(3),
    variants: z
      .array(
        z.object({
          id: z.cuid2().optional(),
          sku: z.string().trim().min(1).max(60),
          options: z.array(z.object({ key: z.string().trim().min(1), value: z.string().trim().min(1) })),
          priceUsdCents: z.number().int().min(1).max(100_000_000),
          compareAtUsdCents: z.number().int().min(1).max(100_000_000).nullable().optional(),
          costUsdCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
          barcode: z.string().trim().max(60).nullable().optional(),
          weightGrams: z.number().int().min(0).max(500_000).nullable().optional(),
          isDefault: z.boolean(),
          isActive: z.boolean(),
          position: z.number().int().min(0).max(200),
          lowStockThreshold: z.number().int().min(0).max(10_000),
        }),
      )
      .min(1, 'At least one variant is required')
      .max(100),
    media: z
      .array(
        z.object({
          id: z.cuid2().optional(),
          key: z.string().trim().min(1).max(200),
          alt: z.string().trim().max(200).optional(),
          width: z.number().int().positive().optional(),
          height: z.number().int().positive().optional(),
          position: z.number().int().min(0).max(50),
          variantId: z.cuid2().nullable().optional(),
        }),
      )
      .max(50),
    attributeValues: z
      .array(
        z.object({
          attributeId: z.cuid2(),
          optionIds: z.array(z.cuid2()).max(30).optional(),
          valueText: z.string().trim().max(500).optional(),
          valueNumber: z.number().optional(),
          valueBool: z.boolean().optional(),
        }),
      )
      .max(200),
  })
  .superRefine((input, ctx) => {
    if (input.variants.filter((v) => v.isDefault).length !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['variants'],
        message: 'Exactly one variant must be the default',
      });
    }
    const skus = new Set<string>();
    input.variants.forEach((v, i) => {
      if (skus.has(v.sku))
        ctx.addIssue({ code: 'custom', path: ['variants', i, 'sku'], message: 'Duplicate variant SKU' });
      skus.add(v.sku);
      if (v.compareAtUsdCents != null && v.compareAtUsdCents <= v.priceUsdCents) {
        ctx.addIssue({
          code: 'custom',
          path: ['variants', i, 'compareAtUsdCents'],
          message: 'Compare-at price must be greater than the price',
        });
      }
    });
    const axisKeys = new Set(input.optionAxes.map((a) => a.key));
    input.variants.forEach((v, i) => {
      if (v.options.length !== axisKeys.size) {
        ctx.addIssue({
          code: 'custom',
          path: ['variants', i, 'options'],
          message: 'Variant must set every option axis',
        });
      }
      for (const o of v.options) {
        if (!axisKeys.has(o.key)) {
          ctx.addIssue({
            code: 'custom',
            path: ['variants', i, 'options'],
            message: `Unknown option axis "${o.key}"`,
          });
        }
      }
    });
  });
export type AdminProductInput = z.infer<typeof adminProductInputSchema>;

export const setProductStatusSchema = z.object({
  productId: z.cuid2(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']),
});
export const archiveProductSchema = z.object({ productId: z.cuid2() });
export const bulkSetProductStatusSchema = z.object({
  productIds: z.array(z.cuid2()).min(1).max(100),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']),
});

export const upsertCategorySchema = z.object({
  id: z.cuid2().optional(),
  slug: slugField,
  parentId: z.cuid2().nullable(),
  position: z.number().int().min(0).max(999),
  imageKey: z.string().trim().max(200).nullable(),
  iconName: z.string().trim().max(40).nullable(),
  isActive: z.boolean(),
  attributeSetId: z.cuid2().nullable(),
  translations: z
    .array(
      z.object({
        locale: z.enum(['en', 'so']),
        name: z.string().trim().min(1).max(80),
        description: z.string().trim().max(2000).optional(),
        metaTitle: z.string().trim().max(70).optional(),
        metaDescription: z.string().trim().max(160).optional(),
      }),
    )
    .length(2),
});
export type UpsertCategoryInput = z.infer<typeof upsertCategorySchema>;

export const moveCategorySchema = z.object({
  categoryId: z.cuid2(),
  parentId: z.cuid2().nullable(),
  position: z.number().int().min(0).max(999),
});

export const upsertBrandSchema = z.object({
  id: z.cuid2().optional(),
  slug: slugField,
  name: z.string().trim().min(1).max(80),
  logoKey: z.string().trim().max(200).nullable(),
  description: z.string().trim().max(2000).nullable(),
  websiteUrl: z.url().max(200).nullable(),
  isFeatured: z.boolean(),
  isActive: z.boolean(),
});
export type UpsertBrandInput = z.infer<typeof upsertBrandSchema>;

export const upsertAttributeSchema = z
  .object({
    id: z.cuid2().optional(),
    key: z
      .string()
      .trim()
      .max(40)
      .regex(/^[a-z0-9_]+$/, 'Use lowercase letters, digits and underscores'),
    type: z.enum(['TEXT', 'SELECT', 'MULTI', 'NUMBER', 'BOOLEAN']),
    unit: z.string().trim().max(12).nullable(),
    isFilterable: z.boolean(),
    isComparable: z.boolean(),
    position: z.number().int().min(0).max(999),
    label: localeLabel,
    options: z
      .array(
        z.object({
          id: z.cuid2().optional(),
          value: z
            .string()
            .trim()
            .max(40)
            .regex(/^[a-z0-9-]+$/),
          position: z.number().int().min(0).max(999),
          label: localeLabel,
        }),
      )
      .max(100),
  })
  .superRefine((input, ctx) => {
    const hasOptions = input.type === 'SELECT' || input.type === 'MULTI';
    if (hasOptions && input.options.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'SELECT and MULTI attributes need at least one option',
      });
    }
    if (!hasOptions && input.options.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Only SELECT and MULTI attributes may have options',
      });
    }
  });
export type UpsertAttributeInput = z.infer<typeof upsertAttributeSchema>;

export const upsertAttributeSetSchema = z.object({
  id: z.cuid2().optional(),
  name: z.string().trim().min(1).max(60),
  items: z
    .array(
      z.object({
        attributeId: z.cuid2(),
        groupName: z.string().trim().min(1).max(40),
        position: z.number().int().min(0).max(999),
        isRequired: z.boolean(),
      }),
    )
    .max(200),
});
export type UpsertAttributeSetInput = z.infer<typeof upsertAttributeSetSchema>;
