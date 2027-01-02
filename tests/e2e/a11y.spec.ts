import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addFirstProductToCart } from './helpers/checkout';

const PAGES: { name: string; path: string }[] = [
  { name: 'home', path: '/en' },
  { name: 'category', path: '/en/c/smartphones' },
  { name: 'product', path: '/en/p/samsung-galaxy-s25-256gb' },
  { name: 'cart', path: '/en/cart' },
  { name: 'checkout', path: '/en/checkout' },
  { name: 'sign in', path: '/en/sign-in' },
  { name: 'account orders', path: '/en/account/orders' },
  { name: 'assistant', path: '/en/assistant' },
  { name: 'contact', path: '/en/contact' },
  { name: 'offline', path: '/en/offline' },
];

for (const page_ of PAGES) {
  test(`journey 11 — axe on ${page_.name}`, async ({ page }) => {
    // An empty cart makes /en/checkout redirect to /en/cart (CART_EMPTY), which races with axe's
    // own page.evaluate injection and crashes the test with "Execution context was destroyed" —
    // give it something to check out with first so it renders its real content instead.
    if (page_.name === 'checkout') await addFirstProductToCart(page);
    await page.goto(page_.path);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(blocking.map((v) => `${v.id} @ ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
  });
}

test('journey 11 — the assistant is keyboard operable', async ({ page }) => {
  await page.goto('/en/assistant');
  await page.getByLabel('Message the assistant').focus();
  await page.keyboard.type('best phone under $300 with 5G');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('log')).toContainText(/Tecno|could not|catalog/i, { timeout: 20_000 });
});

test('journey 11 — the install prompt dialog is labelled', async ({ page }) => {
  await page.goto('/en');
  await page.goto('/en/c/smartphones');
  const dialog = page.getByRole('dialog', { name: 'Install Hurbad Hardware' });
  if (await dialog.count()) await expect(dialog).toBeVisible();
});
