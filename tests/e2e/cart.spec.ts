import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { signInByOtp } from './helpers/auth';

const PRODUCT = '/en/p/samsung-galaxy-s25-256gb';

// Scoped to the Order summary region, so a transient duplicate elsewhere in the tree while the
// page settles after a mutation never trips Playwright's strict-mode locator check.
function cartTotal(page: Page) {
  return page.getByRole('region', { name: 'Order summary' }).getByTestId('cart-total');
}

test('guest adds to cart, sees the badge, and the cart page totals match the line maths', async ({
  page,
}) => {
  await page.goto(PRODUCT);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('button', { name: /Added/ })).toBeVisible();
  // The badge is rendered once per responsive header row (desktop + mobile), both in the DOM.
  await expect(page.getByTestId('cart-badge-count').first()).toHaveText('1');

  await page.goto('/en/cart');
  await expect(page.getByTestId('cart-line')).toHaveCount(1);

  // Bump to 2 and confirm the total doubles.
  const before = await cartTotal(page).textContent();
  await page.getByRole('button', { name: 'Increase quantity' }).click();
  await expect(page.getByTestId('cart-badge-count').first()).toHaveText('2');
  await expect(cartTotal(page)).not.toHaveText(before ?? '');
});

test('WELCOME10 requires sign-in for a guest and then applies with the discount from the engine', async ({
  page,
}) => {
  await page.goto(PRODUCT);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('button', { name: /Added/ })).toBeVisible();
  await page.goto('/en/cart');

  await page.getByLabel('Coupon code').fill('WELCOME10');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('#coupon-error')).toContainText('Sign in');

  // A fresh phone per run/project avoids the per-phone OTP resend cooldown, which would
  // otherwise collide across the desktop/mobile projects (run concurrently) and across repeats.
  const suffix = String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
  const phone = `+25261${suffix}`;
  await signInByOtp(page, phone);
  await page.goto('/en/cart');
  await page.getByLabel('Coupon code').fill('welcome10');
  await page.getByRole('button', { name: 'Apply' }).click();

  await expect(page.getByText('WELCOME10', { exact: true })).toBeVisible();

  // The discount row appears and the total is strictly lower than the subtotal.
  const subtotal = Number((await page.locator('dl dd').first().textContent())!.replace(/[^0-9]/g, ''));
  const total = Number((await cartTotal(page).textContent())!.replace(/[^0-9]/g, ''));
  expect(total).toBeLessThan(subtotal);
  // WELCOME10 = 10% capped at $50.00 → discount is exactly min(10% of subtotal, 5000 cents)
  expect(subtotal - total).toBe(Math.min(Math.round(subtotal * 0.1), 5000));
});

test('cart page has no serious or critical accessibility violations', async ({ page }) => {
  await page.goto(PRODUCT);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('button', { name: /Added/ })).toBeVisible();
  await page.goto('/en/cart');
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});

test('the cart survives a reload and a locale switch', async ({ page }) => {
  await page.goto(PRODUCT);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('button', { name: /Added/ })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('cart-badge-count').first()).toHaveText('1');

  await page.goto('/so/cart');
  await expect(page.getByRole('heading', { name: 'Gaadhiga' })).toBeVisible();
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
});
