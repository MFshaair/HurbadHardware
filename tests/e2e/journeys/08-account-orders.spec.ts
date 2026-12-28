import { expect, test } from '../helpers/demo-customer-auth';

test('account: order list links to a detail page with the timeline and invoice', async ({ page }) => {
  await page.goto('/en/account/orders');
  const firstOrder = page.getByRole('link', { name: /HH-/ }).first();
  const label = await firstOrder.innerText();
  await firstOrder.click();
  await expect(page.getByText(label.split('\n')[0]!)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Download invoice' })).toBeVisible();
});

test('account: navigation reaches every section', async ({ page }) => {
  await page.goto('/en/account');
  for (const [name, heading] of [
    ['Addresses', 'Addresses'],
    ['Loyalty', 'Loyalty points'],
    ['Notifications', 'Notifications'],
    ['Settings', 'Profile'],
  ] as const) {
    const link = page.getByRole('link', { name, exact: true });
    // AccountNav is a horizontally-scrollable row on narrow viewports; bring the target into view
    // before clicking. force: true because the previous item's highlight pill can still overlap
    // the next item's hit box for a moment right after the scroll settles.
    await link.scrollIntoViewIfNeeded();
    await link.click({ force: true });
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
});
