import { expect, test } from '@playwright/test';

test('journey: switching to Somali and KES changes URL, strings and prices', async ({ page }) => {
  await page.goto('/en/p/samsung-galaxy-s25-256gb');
  const usdPrice = await page.getByTestId('product-price').innerText();
  expect(usdPrice).toContain('$');

  // Both switchers are native <select>s; the footer's copy is always present and visible (the
  // header's and the mobile drawer's are responsive duplicates of the same control).
  await page.locator('footer').getByLabel('Language').selectOption('so');
  await page.waitForURL(/\/so\/p\/samsung-galaxy-s25-256gb/);
  // The locale switch's own startTransition can still be pending after the URL changes; wait for
  // it to settle before firing the next navigation-causing interaction (the currency switch).
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('button', { name: 'Ku dar gaadhiga' })).toBeVisible();

  await page.locator('footer').getByLabel('Lacagta').selectOption('KES');
  await expect(page.getByTestId('product-price')).toContainText('KSh', { timeout: 15_000 });

  const alternates = await page
    .locator('link[rel="alternate"][hreflang]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('hreflang')));
  expect(alternates).toEqual(expect.arrayContaining(['en', 'so', 'x-default']));
});
