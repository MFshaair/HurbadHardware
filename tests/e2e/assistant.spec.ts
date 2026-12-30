import { expect, test } from '@playwright/test';

test.describe('journey 10 — AI assistant', () => {
  test('finds a phone from a natural-language question and adds it to the cart', async ({ page }) => {
    await page.goto('/en/assistant');

    await page.getByRole('button', { name: 'Best phone under $300 with 5G' }).click();

    const log = page.getByRole('log');
    await expect(log.getByText('Tecno Spark 30 5G').first()).toBeVisible({ timeout: 20_000 });
    await expect(log.getByText('$249.00').first()).toBeVisible();

    await log
      .getByRole('button', { name: /add to cart/i })
      .first()
      .click();
    // The badge is rendered once per responsive header row (desktop + mobile), both in the DOM.
    await expect(page.getByTestId('cart-badge-count').first()).toHaveText('1');
  });

  test('header entry point opens the assistant', async ({ page }) => {
    await page.goto('/en');
    // Below the `lg` breakpoint, the entry point lives inside the hamburger Sheet rather than
    // the always-visible desktop header cluster (same pattern as catalog.spec.ts's Filters Sheet).
    const menuTrigger = page.getByRole('button', { name: 'Open menu' });
    if (await menuTrigger.isVisible().catch(() => false)) await menuTrigger.click();

    await page.getByRole('link', { name: 'AI assistant' }).click();
    await expect(page).toHaveURL(/\/en\/assistant$/);
    await expect(page.getByRole('heading', { name: 'AI shopping assistant' })).toBeVisible();
  });

  test('product page Ask AI opens the assistant in product-context mode', async ({ page }) => {
    await page.goto('/en/p/tecno-spark-30-5g');
    await page.getByRole('link', { name: 'Ask AI about this product' }).click();
    await expect(page).toHaveURL(/\/en\/assistant\?product=tecno-spark-30-5g$/);

    await page.getByRole('button', { name: 'Is this in stock right now?' }).click();
    await expect(page.getByRole('log').getByText('Tecno Spark 30 5G').first()).toBeVisible({
      timeout: 20_000,
    });
  });

  test('answers in Somali on the Somali locale', async ({ page }) => {
    await page.goto('/so/assistant');
    await expect(page.getByRole('heading', { name: 'Kaaliyaha iibsiga ee AI' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gaarsiinta Muqdisho immisa ayay tahay?' })).toBeVisible();
  });
});
