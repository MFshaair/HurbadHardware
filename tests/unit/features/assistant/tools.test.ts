import { describe, expect, it, vi } from 'vitest';
import { executeTool, toolsForMode, type ToolDeps } from '@/features/assistant/tools';
import type { ListingDTO, ProductCardDTO, ProductDetailDTO } from '@/features/catalog/dto';

const card = (over: Partial<ProductCardDTO> = {}): ProductCardDTO => ({
  id: 'p1',
  slug: 'tecno-spark-30-5g',
  name: 'Tecno Spark 30 5G',
  brand: { name: 'Tecno', slug: 'tecno' },
  category: { slug: 'smartphones', path: 'smartphones', name: 'Smartphones' },
  image: null,
  price: { price: { amount: 24900, currency: 'USD' }, compareAt: null, usdCents: 24900, promotion: null },
  ratingAvg: 4.2,
  ratingCount: 7,
  availability: 'IN_STOCK',
  defaultVariantId: 'v1',
  isNew: true,
  hasOfficialWarranty: true,
  ...over,
});

const detail = (over: Partial<ProductDetailDTO> = {}): ProductDetailDTO => ({
  ...card(),
  shortDescription: 'Fast 5G phone',
  descriptionHtml: null,
  warrantyMonths: 12,
  images: [],
  variants: [],
  optionAxes: [],
  specs: [],
  breadcrumbs: [],
  seo: { title: 't', description: 'd' },
  ...over,
});

const ctx = { locale: 'en', currency: 'USD', country: 'SO' } as const;

function deps(over: Partial<ToolDeps> = {}): ToolDeps {
  return {
    listProducts: vi.fn(async (): Promise<ListingDTO> => ({
      items: [card()],
      total: 1,
      page: 1,
      pageSize: 24,
      facets: [],
      sort: 'relevance',
      appliedFilters: [],
    })),
    getProductBySlug: vi.fn(async () => null),
    getCompareData: vi.fn(async () => ({
      products: [card(), card({ id: 'p2', slug: 'x', name: 'X' })],
      categoryName: 'Smartphones',
      rows: [{ key: 'ram', label: 'RAM', unit: null, values: ['8GB', '6GB'], allEqual: false }],
    })),
    getCategoryTree: vi.fn(async () => [
      {
        id: 'c1',
        slug: 'smartphones',
        path: 'smartphones',
        name: 'Smartphones',
        iconName: null,
        children: [],
      },
    ]),
    listDeliveryZones: vi.fn(async () => [
      {
        id: 'z1',
        city: 'Mogadishu',
        name: 'Mogadishu',
        feeUsdCents: 300,
        freeShippingThresholdUsdCents: 50000,
        codEnabled: true,
        etaMinDays: 1,
        etaMaxDays: 2,
      },
    ]),
    ...over,
  };
}

describe('toolsForMode', () => {
  it('exposes all five tools in general mode and three in product mode', () => {
    expect(toolsForMode('general').map((t) => t.name)).toEqual([
      'search_products',
      'get_product',
      'compare_products',
      'get_category_tree',
      'get_delivery_info',
    ]);
    expect(toolsForMode('product').map((t) => t.name)).toEqual([
      'get_product',
      'compare_products',
      'get_delivery_info',
    ]);
  });
});

describe('executeTool', () => {
  it('search_products maps input to ListingParams and returns compact items + cards', async () => {
    const d = deps();
    const res = await executeTool(
      'search_products',
      { query: 'phone 5G', priceMaxUsdCents: 30000, filters: { network: ['5g'] }, inStock: true, limit: 6 },
      ctx,
      d,
    );
    expect(d.listProducts).toHaveBeenCalledWith(
      {
        q: 'phone 5G',
        categoryPath: undefined,
        brandSlug: undefined,
        sort: 'relevance',
        page: 1,
        filters: { network: ['5g'] },
        priceMin: undefined,
        priceMax: 300,
        inStock: true,
      },
      'en',
      'USD',
    );
    const parsed = JSON.parse(res.text) as {
      total: number;
      items: { slug: string; price: string; availability: string }[];
    };
    expect(parsed.total).toBe(1);
    expect(parsed.items[0]).toMatchObject({
      slug: 'tecno-spark-30-5g',
      price: '$249.00',
      availability: 'IN_STOCK',
    });
    expect(res.products?.map((p) => p.slug)).toEqual(['tecno-spark-30-5g']);
  });

  it('search_products caps limit at 8', async () => {
    const d = deps({
      listProducts: vi.fn(async (): Promise<ListingDTO> => ({
        items: Array.from({ length: 12 }, (_, i) => card({ id: `p${i}`, slug: `s${i}` })),
        total: 12,
        page: 1,
        pageSize: 24,
        facets: [],
        sort: 'relevance',
        appliedFilters: [],
      })),
    });
    const res = await executeTool('search_products', { query: 'x', limit: 50 }, ctx, d);
    expect(res.products).toHaveLength(8);
  });

  it('get_product returns NOT_FOUND text for unknown slug without throwing', async () => {
    const res = await executeTool('get_product', { slug: 'nope' }, ctx, deps());
    expect(res.isError).toBe(true);
    expect(JSON.parse(res.text)).toEqual({ error: 'PRODUCT_NOT_FOUND', slug: 'nope' });
  });

  it('get_product follows slug redirects and returns variants with availability', async () => {
    const fullDetail = detail({
      variants: [
        {
          id: 'v1',
          sku: 'TS30-8-128',
          options: [{ key: 'storage', value: '128gb', label: '128GB' }],
          price: {
            price: { amount: 24900, currency: 'USD' },
            compareAt: null,
            usdCents: 24900,
            promotion: null,
          },
          availability: 'IN_STOCK',
          availableQty: 12,
          images: [],
          isDefault: true,
        },
      ],
      specs: [{ group: 'Performance', rows: [{ key: 'ram', label: 'RAM', value: '8GB', comparable: true }] }],
    });
    const getProductBySlug = vi
      .fn()
      .mockResolvedValueOnce({ redirectTo: 'tecno-spark-30-5g' })
      .mockResolvedValueOnce(fullDetail);
    const res = await executeTool('get_product', { slug: 'old-slug' }, ctx, deps({ getProductBySlug }));
    expect(getProductBySlug).toHaveBeenCalledTimes(2);
    const parsed = JSON.parse(res.text) as {
      product: {
        slug: string;
        variants: { sku: string; availableQty: number }[];
        specs: Record<string, string>;
      };
    };
    expect(parsed.product.slug).toBe('tecno-spark-30-5g');
    expect(parsed.product.variants[0]).toMatchObject({ sku: 'TS30-8-128', availableQty: 12 });
    expect(parsed.product.specs).toEqual({ RAM: '8GB' });
    expect(res.products?.[0]?.slug).toBe('tecno-spark-30-5g');
  });

  it('compare_products resolves slugs to ids and returns rows', async () => {
    const getProductBySlug = vi.fn(async (slug: string) =>
      slug === 'a' ? detail({ id: 'p1' }) : detail({ id: 'p2' }),
    );
    const d = deps({ getProductBySlug });
    const res = await executeTool('compare_products', { slugs: ['a', 'b'] }, ctx, d);
    expect(d.getCompareData).toHaveBeenCalledWith(['p1', 'p2'], 'en', 'USD');
    expect(JSON.parse(res.text)).toMatchObject({ rows: [{ label: 'RAM', values: ['8GB', '6GB'] }] });
    expect(res.products).toHaveLength(2);
  });

  it('compare_products surfaces COMPARE_MIXED_CATEGORY as a tool error', async () => {
    const { AppError } = await import('@/lib/errors');
    const d = deps({
      getProductBySlug: vi.fn(async () => detail()),
      getCompareData: vi.fn(async () => {
        throw new AppError('COMPARE_MIXED_CATEGORY');
      }),
    });
    const res = await executeTool('compare_products', { slugs: ['a', 'b'] }, ctx, d);
    expect(res.isError).toBe(true);
    expect(JSON.parse(res.text)).toEqual({ error: 'COMPARE_MIXED_CATEGORY' });
  });

  it('get_delivery_info defaults to ctx.country and formats fees', async () => {
    const d = deps();
    const res = await executeTool('get_delivery_info', {}, ctx, d);
    expect(d.listDeliveryZones).toHaveBeenCalledWith('SO');
    expect(JSON.parse(res.text)).toEqual({
      country: 'SO',
      zones: [{ city: 'Mogadishu', fee: '$3.00', freeShippingFrom: '$500.00', cod: true, eta: '1-2 days' }],
    });
  });

  it('get_delivery_info filters by city case-insensitively and reports unknown cities', async () => {
    const res = await executeTool('get_delivery_info', { city: 'hargeisa' }, ctx, deps());
    expect(JSON.parse(res.text)).toEqual({
      country: 'SO',
      zones: [],
      note: 'No delivery zone for "hargeisa" in SO; store pickup may be available.',
    });
  });

  it('rejects invalid input with a VALIDATION_ERROR tool error', async () => {
    const res = await executeTool('get_product', { slug: 42 }, ctx, deps());
    expect(res.isError).toBe(true);
    expect((JSON.parse(res.text) as { error: string }).error).toBe('VALIDATION_ERROR');
  });

  it('rejects unknown tool names', async () => {
    const res = await executeTool('drop_tables', {}, ctx, deps());
    expect(res.isError).toBe(true);
    expect((JSON.parse(res.text) as { error: string }).error).toBe('UNKNOWN_TOOL');
  });
});
