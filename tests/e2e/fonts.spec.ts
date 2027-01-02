import { expect, test } from '@playwright/test';

test.describe('font loading', () => {
  test('no font request leaves our own origin', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (
        req.resourceType() === 'font' &&
        url.origin !== new URL(page.url() || 'http://localhost:3000').origin
      )
        external.push(req.url());
      if (/fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) external.push(req.url());
    });
    await page.goto('/en');
    await page.waitForLoadState('networkidle');
    expect(external, `external font requests: ${external.join(', ')}`).toEqual([]);
  });

  test('the display font is applied to headings', async ({ page }) => {
    await page.goto('/en');
    const family = await page
      .locator('h1, h2')
      .first()
      .evaluate((el) => getComputedStyle(el).fontFamily);
    expect(family).toContain('Sora');
  });
});
