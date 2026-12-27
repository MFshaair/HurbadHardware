import { expect, test, type Page } from '@playwright/test';

// The footer's switcher is always in the DOM and visible at every viewport (the header's and the
// mobile drawer's copies are responsive duplicates of the same control), so target it directly.
function currencySelect(page: Page) {
  return page.locator('footer').getByLabel('Currency');
}

// Scoped to the Order summary region: a brief duplicate cart-total node can otherwise appear
// elsewhere in the tree while the page settles after router.refresh(), tripping strict mode.
function cartTotal(page: Page) {
  return page.getByRole('region', { name: 'Order summary' }).getByTestId('cart-total');
}

test('switching currency changes the displayed cart total and persists across a reload', async ({ page }) => {
  await page.goto('/en/p/samsung-galaxy-s25-256gb');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('button', { name: /Added/ })).toBeVisible();
  await page.goto('/en/cart');

  const usdTotal = (await cartTotal(page).textContent())!;
  expect(usdTotal).toContain('$');

  await currencySelect(page).selectOption('KES');

  await expect(cartTotal(page)).toContainText('KSh');
  const kesTotal = (await cartTotal(page).textContent())!;
  expect(kesTotal).not.toBe(usdTotal);

  await page.reload();
  await expect(cartTotal(page)).toContainText('KSh');
  expect(
    await page
      .context()
      .cookies()
      .then((c) => c.find((x) => x.name === 'hh_currency')?.value),
  ).toBe('KES');
});

test('KES totals are rounded up to the nearest 10 KES', async ({ page }) => {
  await page.goto('/en/p/samsung-galaxy-s25-256gb');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('button', { name: /Added/ })).toBeVisible();
  await page.goto('/en/cart');

  await currencySelect(page).selectOption('KES');

  const text = (await cartTotal(page).textContent())!;
  const value = Number(text.replace(/[^0-9]/g, ''));
  expect(value % 10).toBe(0); // roundToMinor 1000 minor = 10 KES
});
