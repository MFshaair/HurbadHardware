import { beforeAll, describe, expect, it } from 'vitest';
import { truncateAll as truncate } from '../truncate';
import { seedCatalogFixture } from '../../fixtures/catalog-fixtures';
import sitemap from '@/app/sitemap';
import robots from '@/app/robots';

describe('sitemap', () => {
  beforeAll(async () => {
    await truncate();
    await seedCatalogFixture();
  });

  it('lists every locale of the home page with alternates', async () => {
    const entries = await sitemap();
    const home = entries.filter((e) => /\/(en|so)$/.test(e.url));
    expect(home).toHaveLength(2);
    expect(home[0]!.alternates?.languages).toMatchObject({ en: expect.any(String), so: expect.any(String) });
  });

  it('includes active products and excludes DRAFT and deleted ones', async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith('/en/p/apple-iphone-17'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/so/p/apple-iphone-17'))).toBe(true);
    expect(urls.some((u) => u.includes('draft-decoy'))).toBe(false);
    expect(urls.some((u) => u.includes('deleted-decoy'))).toBe(false);
  });

  it('includes categories and brands', async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith('/en/c/smartphones'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/en/b/samsung'))).toBe(true);
  });
});

describe('robots', () => {
  it('disallows the private areas listed in 08 §9', () => {
    const rules = robots();
    const disallow = Array.isArray(rules.rules) ? rules.rules[0]!.disallow : rules.rules.disallow;
    const list = Array.isArray(disallow) ? disallow : [disallow];
    for (const path of [
      '/admin',
      '/api',
      '/en/checkout',
      '/en/account',
      '/en/cart',
      '/en/compare',
      '/en/search',
      '/so/search',
    ]) {
      expect(list).toContain(path);
    }
    expect(rules.sitemap).toContain('/sitemap.xml');
  });
});
