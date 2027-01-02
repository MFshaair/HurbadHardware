// 11-security.md §11 checklist: "Injection: only Prisma or Prisma.sql tagged templates; no
// string-concatenated SQL."
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { listProducts } from '@/features/catalog/queries';
import { parseListingParams } from '@/features/catalog/params';
import { truncateAll } from '../truncate';
import { createProduct } from '../../fixtures/factories';

/**
 * ADR-012: listing and search run raw SQL (tsvector + pg_trgm) through Prisma.sql tagged
 * templates. These payloads must be treated as data: no error, no extra rows, no dropped table.
 */
const PAYLOADS = [
  '\'; DROP TABLE "Product"; --',
  "' OR '1'='1",
  "' OR 1=1--",
  '1; SELECT pg_sleep(5)--',
  "%' UNION SELECT NULL, NULL, NULL--",
  '\\\'; DELETE FROM "Order"; --',
  'x\u0000y',
  "');\nCREATE TABLE pwned(i int);--",
  '\' AND (SELECT COUNT(*) FROM "User") > 0 --',
  '*/ OR 1=1 /*',
];

describe('SQL injection attempts on listProducts (11 §11)', () => {
  let productCount = 0;

  beforeAll(async () => {
    await truncateAll();
    await createProduct({ categoryPath: 'smartphones', variants: [{ priceUsdCents: 9900, stock: 5 }] });
    await createProduct({ categoryPath: 'smartphones', variants: [{ priceUsdCents: 19900, stock: 5 }] });
    productCount = await db.product.count();
    expect(productCount).toBe(2);
  });

  it.each(PAYLOADS)('q=%j is treated as a literal search term', async (payload) => {
    const res = await listProducts({ q: payload, sort: 'relevance', page: 1, filters: {} }, 'en', 'USD');
    expect(res.items.length).toBeLessThanOrEqual(productCount);
    expect(res.total).toBeLessThanOrEqual(productCount);
    expect(await db.product.count()).toBe(productCount);
  });

  it.each(PAYLOADS)('categoryPath=%j returns an empty listing, not an error', async (payload) => {
    const res = await listProducts(
      { categoryPath: payload, sort: 'newest', page: 1, filters: {} },
      'en',
      'USD',
    );
    expect(res.items).toEqual([]);
    expect(await db.product.count()).toBe(productCount);
  });

  it.each(PAYLOADS)('brandSlug=%j returns an empty listing', async (payload) => {
    const res = await listProducts({ brandSlug: payload, sort: 'newest', page: 1, filters: {} }, 'en', 'USD');
    expect(res.items).toEqual([]);
  });

  it('attribute filter keys and values are parameterised', async () => {
    for (const payload of PAYLOADS) {
      const res = await listProducts(
        { sort: 'relevance', page: 1, filters: { [payload]: [payload], ram: [payload] } },
        'en',
        'USD',
      );
      expect(Array.isArray(res.items)).toBe(true);
      expect(await db.product.count()).toBe(productCount);
    }
  });

  it('sort is a closed enum: an unknown value falls back at the real validation boundary', () => {
    // listProducts itself is only ever called with parseListingParams's already-validated
    // output (every real caller — the category, brand and search pages — goes through it
    // first), so that's the boundary this closed-enum guarantee actually belongs to.
    const params = parseListingParams({ sort: 'price_asc; DROP TABLE "Product"' });
    expect(['relevance', 'price_asc', 'price_desc', 'newest', 'rating', 'bestselling']).toContain(
      params.sort,
    );
  });

  it('an unknown sort value reaching listProducts directly still never reaches SQL unsafely', async () => {
    const res = await listProducts(
      { sort: 'price_asc; DROP TABLE "Product"' as never, page: 1, filters: {} },
      'en',
      'USD',
    );
    expect(Array.isArray(res.items)).toBe(true);
    expect(await db.product.count()).toBe(productCount);
  });

  it('page and price bounds are coerced to safe numbers at the real validation boundary', () => {
    // page/priceMin/priceMax arrive from a URL query string (always text), so exercise
    // parseListingParams with the malformed strings an attacker could actually send, not values
    // (NaN, -Infinity) a URL can never literally carry.
    const params = parseListingParams({ page: 'NaN', priceMin: '-Infinity', priceMax: 'NaN' });
    expect(Number.isInteger(params.page)).toBe(true);
    expect(params.page).toBeGreaterThanOrEqual(1);
    expect(params.priceMin).toBeUndefined();
    expect(params.priceMax).toBeUndefined();
  });

  it('the schema is intact and no table was created by any payload', async () => {
    const rows = await db.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'pwned'
    `;
    expect(rows).toEqual([]);
    expect(await db.product.count()).toBe(productCount);
  });
});
