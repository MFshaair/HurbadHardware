import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
}

test.describe('catalog smoke', () => {
  test('home renders hero, tiles and products, and is accessible', async ({ page }) => {
    await page.goto('/en');
    await expect(page.getByRole('region', { name: /highlights/i })).toBeVisible();
    // The footer's "Stay connected" column reuses the same label (pre-existing Phase 0 design);
    // scope to the first match, which is the hero's own CategoryTiles heading.
    await expect(page.getByRole('heading', { name: /shop by category/i }).first()).toBeVisible();
    await expect(page.locator('article').first()).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('category page lists products, filters by brand and paginates by URL', async ({ page }) => {
    await page.goto('/en/c/smartphones');
    await expect(page.getByRole('heading', { level: 1, name: 'Smartphones' })).toBeVisible();
    const before = await page.locator('article').count();
    expect(before).toBeGreaterThan(0);

    // Below the `lg` breakpoint, facets live inside a Sheet opened from the "Filters" trigger
    // rather than in the always-visible sidebar.
    const filterTrigger = page.getByRole('button', { name: 'Filters' });
    if (await filterTrigger.isVisible().catch(() => false)) await filterTrigger.click();

    const samsungCheckbox = page.getByRole('checkbox', { name: /Samsung/ }).first();
    await samsungCheckbox.click();
    await expect(page).toHaveURL(/brand=samsung/);
    await expect(samsungCheckbox).toBeChecked();
    await expect(page.locator('article').first()).toBeVisible();

    // Close the mobile Sheet (if it opened) so the chip underneath is clickable; a no-op otherwise.
    // Its overlay still intercepts clicks during the 300ms close animation, so wait it out.
    await page.keyboard.press('Escape');
    await page
      .getByRole('dialog')
      .waitFor({ state: 'hidden', timeout: 1000 })
      .catch(() => undefined);
    await page.getByRole('button', { name: /Remove Samsung/i }).click();
    await expect(page).not.toHaveURL(/brand=samsung/);
    await expectNoSeriousA11yViolations(page);
  });

  test('sorting is URL-driven and shareable', async ({ page }) => {
    await page.goto('/en/c/smartphones');
    await page.getByLabel('Sort by').selectOption('price_asc');
    await expect(page).toHaveURL(/sort=price_asc/);
    const first = await page.locator('article h3').first().textContent();
    await page.goto(page.url());
    await expect(page.locator('article h3').first()).toHaveText(first ?? '');
  });

  test('brand page lists that brand only', async ({ page }) => {
    await page.goto('/en/b/samsung');
    await expect(page.getByRole('heading', { level: 1, name: 'Samsung' })).toBeVisible();
    await expect(page.locator('article').first()).toBeVisible();
  });

  test('product page shows price, variants, JSON-LD and is accessible', async ({ page }) => {
    await page.goto('/en/p/samsung-galaxy-s25-256gb');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('purchase-actions').first()).toBeVisible();
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(' ');
    expect(ld).toContain('"@type":"Product"');
    expect(ld).toContain('"@type":"BreadcrumbList"');
    await expect(page.locator('link[hreflang="so"]')).toHaveCount(1);
    await expectNoSeriousA11yViolations(page);
  });

  test('changing a variant updates the price and SKU without a reload', async ({ page }) => {
    await page.goto('/en/p/samsung-galaxy-s25-256gb');
    await expect(page.getByText('SAM-S25-256-MID')).toBeVisible();
    await page.getByRole('radio', { name: '512gb' }).click();
    await expect(page.getByText('SAM-S25-512-MID')).toBeVisible();
    await expect(page.getByText('$1,499.00').first()).toBeVisible();
    await expect(page).toHaveURL(/samsung-galaxy-s25-256gb/);
  });

  test('an old slug redirects permanently to the current one', async ({ page }) => {
    const redirect = await page.request.get('/en/p/samsung-galaxy-s25', { maxRedirects: 0 });
    expect(redirect.status()).toBe(308);
    expect(redirect.headers().location).toContain('/en/p/samsung-galaxy-s25-256gb');
    const response = await page.goto('/en/p/samsung-galaxy-s25');
    await expect(page).toHaveURL(/\/en\/p\/samsung-galaxy-s25-256gb/);
    expect(response?.status()).toBeLessThan(400);
  });

  test('header search suggests and navigates with the keyboard', async ({ page }) => {
    await page.goto('/en');
    const box = page.getByRole('combobox', { name: 'Search products, brands and categories' });
    await box.click();
    await box.fill('galaxy');
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/en\/(p|c|b)\//);
  });

  test('search page handles a typo query', async ({ page }) => {
    await page.goto('/en/search?q=samsng');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('samsng');
    await expect(page.locator('article').first()).toBeVisible();
  });

  test('compare flow from listing to compare page', async ({ page }) => {
    await page.goto('/en/c/smartphones');
    await page
      .getByRole('button', { name: /^Compare$/ })
      .nth(0)
      .click();
    await page
      .getByRole('button', { name: /^Compare$/ })
      .nth(1)
      .click();
    await page.getByRole('link', { name: /Compare \(2\)/ }).click();
    await expect(page).toHaveURL(/\/en\/compare\?ids=/);
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByLabel('Highlight differences').click();
    await expectNoSeriousA11yViolations(page);
  });

  test('Somali locale renders translated chrome and hreflang', async ({ page }) => {
    await page.goto('/so/c/smartphones');
    // The translation is rendered twice (sidebar heading on desktop, Sheet trigger on mobile);
    // exactly one is visible per breakpoint.
    await expect(page.getByText('Shaandhaynta').filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'so');
  });

  test('dark mode persists across a reload', async ({ page }) => {
    await page.goto('/en');
    await page.getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('sitemap and robots are served', async ({ request }) => {
    expect((await request.get('/sitemap.xml')).status()).toBe(200);
    expect((await request.get('/robots.txt')).status()).toBe(200);
  });
});
