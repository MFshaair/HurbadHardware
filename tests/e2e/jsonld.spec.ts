import { expect, test } from '@playwright/test';
import { extractJsonLdBlocks, validateProductPageJsonLd } from '../../src/lib/seo/jsonld-validate';

test.describe('M8 — structured data', () => {
  test('the product page emits valid Product, Offer, BreadcrumbList and Organization JSON-LD', async ({
    page,
  }) => {
    await page.goto('/en/p/samsung-galaxy-s25-256gb');
    const blocks = extractJsonLdBlocks(await page.content());
    expect(validateProductPageJsonLd(blocks)).toEqual([]);
  });

  test('the Somali product page emits the same block types', async ({ page }) => {
    await page.goto('/so/p/samsung-galaxy-s25-256gb');
    const types = extractJsonLdBlocks(await page.content()).map((b) => (b as { '@type': string })['@type']);
    expect(types).toEqual(expect.arrayContaining(['Product', 'BreadcrumbList', 'Organization']));
  });

  test('hreflang alternates are present on the product page', async ({ page }) => {
    await page.goto('/en/p/samsung-galaxy-s25-256gb');
    await expect(page.locator('link[rel="alternate"][hreflang="so"]')).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
  });
});
