import type Anthropic from '@anthropic-ai/sdk';
import type { CountryCode, CurrencyCode, Locale } from '@prisma/client';
import { z } from 'zod';
import { getCategoryTree, getCompareData, getProductBySlug, listProducts } from '@/features/catalog';
import type { CategoryNodeDTO, ProductCardDTO, ProductDetailDTO } from '@/features/catalog/dto';
import { listDeliveryZones } from '@/features/checkout';
import { AppError } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import type { ToolResultPayload } from './ports';

export type ToolName =
  'search_products' | 'get_product' | 'compare_products' | 'get_category_tree' | 'get_delivery_info';

export const ALL_TOOLS: readonly ToolName[] = [
  'search_products',
  'get_product',
  'compare_products',
  'get_category_tree',
  'get_delivery_info',
];
/** docs/flows F12: product-context mode restricts tools. */
export const PRODUCT_CONTEXT_TOOLS: readonly ToolName[] = [
  'get_product',
  'compare_products',
  'get_delivery_info',
];

const MAX_ITEMS = 8;

// ── Input schemas (shared between the JSON schema sent to Claude and runtime validation) ──

const searchProductsInput = z.object({
  query: z.string().trim().max(120).optional(),
  categoryPath: z
    .string()
    .regex(/^[a-z0-9-]+(\/[a-z0-9-]+){0,2}$/)
    .optional(),
  brandSlug: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  filters: z.record(z.string(), z.array(z.string().max(40)).max(10)).optional(),
  priceMinUsdCents: z.number().int().min(0).optional(),
  priceMaxUsdCents: z.number().int().min(0).optional(),
  inStock: z.boolean().optional(),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'newest', 'rating', 'bestselling']).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
const getProductInput = z.object({ slug: z.string().regex(/^[a-z0-9-]+$/) });
const compareProductsInput = z.object({
  slugs: z
    .array(z.string().regex(/^[a-z0-9-]+$/))
    .min(2)
    .max(4),
});
const getCategoryTreeInput = z.object({});
const getDeliveryInfoInput = z.object({
  country: z.enum(['SO', 'KE', 'ET', 'DJ', 'UG']).optional(),
  city: z.string().trim().max(60).optional(),
});

const TOOL_DEFS: Record<ToolName, Anthropic.Tool> = {
  search_products: {
    name: 'search_products',
    description:
      'Search the Hurbad Hardware catalog. Returns up to 8 products with live price and availability. Use categoryPath (e.g. "smartphones", "laptops/gaming-laptops") and filters (attribute key -> option values, e.g. {"ram":["8gb"],"network":["5g"]}) to narrow. Prices are USD cents.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Free-text search terms' },
        categoryPath: {
          type: 'string',
          description: 'Category path such as "smartphones" or "networking/routers"',
        },
        brandSlug: { type: 'string', description: 'Brand slug such as "samsung"' },
        filters: {
          type: 'object',
          additionalProperties: { type: 'array', items: { type: 'string' } },
          description: 'Attribute filters: key -> option values',
        },
        priceMinUsdCents: { type: 'integer' },
        priceMaxUsdCents: { type: 'integer' },
        inStock: { type: 'boolean', description: 'Only products available now' },
        sort: {
          type: 'string',
          enum: ['relevance', 'price_asc', 'price_desc', 'newest', 'rating', 'bestselling'],
        },
        limit: { type: 'integer', description: '1-8' },
      },
    },
  },
  get_product: {
    name: 'get_product',
    description:
      'Get full details for one product by slug: variants with live price and stock, specifications, warranty.',
    input_schema: { type: 'object', properties: { slug: { type: 'string' } }, required: ['slug'] },
  },
  compare_products: {
    name: 'compare_products',
    description:
      'Compare 2-4 products from the same category by slug. Returns one row per comparable specification.',
    input_schema: {
      type: 'object',
      properties: { slugs: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 } },
      required: ['slugs'],
    },
  },
  get_category_tree: {
    name: 'get_category_tree',
    description:
      'List all catalog categories with their paths (use a path with search_products.categoryPath).',
    input_schema: { type: 'object', properties: {} },
  },
  get_delivery_info: {
    name: 'get_delivery_info',
    description:
      'Delivery zones, fees, free-shipping thresholds, cash-on-delivery availability and ETA for a country (defaults to the customer country) and optional city.',
    input_schema: {
      type: 'object',
      properties: {
        country: { type: 'string', enum: ['SO', 'KE', 'ET', 'DJ', 'UG'] },
        city: { type: 'string' },
      },
    },
  },
};

export function toolsForMode(mode: 'general' | 'product'): Anthropic.Tool[] {
  const names = mode === 'product' ? PRODUCT_CONTEXT_TOOLS : ALL_TOOLS;
  return names.map((n) => TOOL_DEFS[n]);
}

export interface ToolContext {
  locale: Locale;
  currency: CurrencyCode;
  country: CountryCode;
}

export interface ToolDeps {
  listProducts: typeof listProducts;
  getProductBySlug: typeof getProductBySlug;
  getCompareData: typeof getCompareData;
  getCategoryTree: typeof getCategoryTree;
  listDeliveryZones: typeof listDeliveryZones;
}

export const defaultToolDeps: ToolDeps = {
  listProducts,
  getProductBySlug,
  getCompareData,
  getCategoryTree,
  listDeliveryZones,
};

// ── Compact serialisers (what the model sees; keep small to save tokens) ──

function compactCard(p: ProductCardDTO, locale: Locale) {
  return {
    slug: p.slug,
    name: p.name,
    brand: p.brand?.name ?? null,
    category: p.category.path,
    price: formatMoney(p.price.price, locale),
    compareAt: p.price.compareAt ? formatMoney(p.price.compareAt, locale) : null,
    promotionEndsAt: p.price.promotion?.endsAt ?? null,
    availability: p.availability,
    rating: p.ratingCount > 0 ? `${p.ratingAvg.toFixed(1)} (${p.ratingCount})` : null,
    officialWarranty: p.hasOfficialWarranty,
  };
}

function compactDetail(p: ProductDetailDTO, locale: Locale) {
  const specs: Record<string, string> = {};
  for (const group of p.specs) for (const row of group.rows) specs[row.label] = row.value;
  return {
    ...compactCard(p, locale),
    shortDescription: p.shortDescription,
    warrantyMonths: p.warrantyMonths,
    variants: p.variants.map((v) => ({
      variantId: v.id,
      sku: v.sku,
      options: v.options.map((o) => o.label).join(' / '),
      price: formatMoney(v.price.price, locale),
      availability: v.availability,
      availableQty: v.availableQty,
    })),
    specs,
  };
}

function flattenCategories(nodes: CategoryNodeDTO[], out: { path: string; name: string }[] = []) {
  for (const n of nodes) {
    out.push({ path: n.path, name: n.name });
    if (n.children.length > 0) flattenCategories(n.children, out);
  }
  return out;
}

function toolError(error: string, extra: Record<string, unknown> = {}): ToolResultPayload {
  return { text: JSON.stringify({ error, ...extra }), isError: true };
}

async function resolveDetail(
  slug: string,
  ctx: ToolContext,
  deps: ToolDeps,
): Promise<ProductDetailDTO | null> {
  let result = await deps.getProductBySlug(slug, ctx.locale, ctx.currency);
  if (result && 'redirectTo' in result)
    result = await deps.getProductBySlug(result.redirectTo, ctx.locale, ctx.currency);
  return result && !('redirectTo' in result) ? result : null;
}

// ── Executor ──

export async function executeTool(
  name: string,
  rawInput: unknown,
  ctx: ToolContext,
  deps: ToolDeps = defaultToolDeps,
): Promise<ToolResultPayload> {
  try {
    switch (name as ToolName) {
      case 'search_products': {
        const parsed = searchProductsInput.safeParse(rawInput);
        if (!parsed.success)
          return toolError('VALIDATION_ERROR', { issues: parsed.error.issues.map((i) => i.message) });
        const input = parsed.data;
        const limit = Math.min(input.limit ?? MAX_ITEMS, MAX_ITEMS);
        // listProducts takes priceMin/priceMax in display-currency major units (08 §4 step 4). The
        // assistant always works in USD cents, so convert to USD major units here.
        const listing = await deps.listProducts(
          {
            q: input.query,
            categoryPath: input.categoryPath,
            brandSlug: input.brandSlug,
            sort: input.sort ?? 'relevance',
            page: 1,
            filters: input.filters ?? {},
            priceMin: input.priceMinUsdCents !== undefined ? input.priceMinUsdCents / 100 : undefined,
            priceMax: input.priceMaxUsdCents !== undefined ? input.priceMaxUsdCents / 100 : undefined,
            inStock: input.inStock,
          },
          ctx.locale,
          ctx.currency,
        );
        const items = listing.items.slice(0, limit);
        return {
          text: JSON.stringify({ total: listing.total, items: items.map((p) => compactCard(p, ctx.locale)) }),
          products: items,
        };
      }
      case 'get_product': {
        const parsed = getProductInput.safeParse(rawInput);
        if (!parsed.success)
          return toolError('VALIDATION_ERROR', { issues: parsed.error.issues.map((i) => i.message) });
        const detail = await resolveDetail(parsed.data.slug, ctx, deps);
        if (!detail) return toolError('PRODUCT_NOT_FOUND', { slug: parsed.data.slug });
        return { text: JSON.stringify({ product: compactDetail(detail, ctx.locale) }), products: [detail] };
      }
      case 'compare_products': {
        const parsed = compareProductsInput.safeParse(rawInput);
        if (!parsed.success)
          return toolError('VALIDATION_ERROR', { issues: parsed.error.issues.map((i) => i.message) });
        const details = await Promise.all(parsed.data.slugs.map((s) => resolveDetail(s, ctx, deps)));
        const missing = parsed.data.slugs.filter((_, i) => !details[i]);
        if (missing.length > 0) return toolError('PRODUCT_NOT_FOUND', { slugs: missing });
        const found = details.filter((d): d is ProductDetailDTO => d !== null);
        const ids = found.map((d) => d.id);
        const compare = await deps.getCompareData(ids, ctx.locale, ctx.currency);
        return {
          text: JSON.stringify({
            products: compare.products.map((p) => compactCard(p, ctx.locale)),
            rows: compare.rows.map((r) => ({ label: r.label, values: r.values })),
          }),
          products: compare.products,
        };
      }
      case 'get_category_tree': {
        getCategoryTreeInput.parse(rawInput ?? {});
        const tree = await deps.getCategoryTree(ctx.locale);
        return { text: JSON.stringify({ categories: flattenCategories(tree) }) };
      }
      case 'get_delivery_info': {
        const parsed = getDeliveryInfoInput.safeParse(rawInput ?? {});
        if (!parsed.success)
          return toolError('VALIDATION_ERROR', { issues: parsed.error.issues.map((i) => i.message) });
        const country = parsed.data.country ?? ctx.country;
        const zones = await deps.listDeliveryZones(country);
        const wanted = parsed.data.city?.toLowerCase();
        const filtered = wanted
          ? zones.filter((z) => z.city.toLowerCase() === wanted || z.name.toLowerCase() === wanted)
          : zones;
        const body: Record<string, unknown> = {
          country,
          zones: filtered.map((z) => ({
            city: z.name,
            fee: formatMoney({ amount: z.feeUsdCents, currency: 'USD' }, ctx.locale),
            freeShippingFrom:
              z.freeShippingThresholdUsdCents !== null
                ? formatMoney({ amount: z.freeShippingThresholdUsdCents, currency: 'USD' }, ctx.locale)
                : null,
            cod: z.codEnabled,
            eta: `${z.etaMinDays}-${z.etaMaxDays} days`,
          })),
        };
        if (wanted && filtered.length === 0) {
          body.note = `No delivery zone for "${parsed.data.city}" in ${country}; store pickup may be available.`;
        }
        return { text: JSON.stringify(body) };
      }
      default:
        return toolError('UNKNOWN_TOOL', { name });
    }
  } catch (err) {
    if (err instanceof AppError) return toolError(err.code);
    throw err;
  }
}
