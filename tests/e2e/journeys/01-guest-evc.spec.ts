import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { choosePaymentMethod, fillContact, fillDeliveryAddress, placeOrder } from '../helpers/checkout';
import { readFakeMessages, runFakeInngest } from '../helpers/fake';

test('journey 1 — guest buys with EVC Plus and lands on the confirmation', async ({ page, request }) => {
  await page.goto('/en/c/smartphones');
  // A fresh browser context's first request needs its middleware-issued cart-token cookie to
  // settle before any mutation (see addFirstProductToCart's own comment in helpers/checkout.ts).
  await page.waitForLoadState('networkidle');
  await page
    .getByRole('link', { name: /galaxy s25/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/en\/p\//);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByTestId('cart-badge-count').first()).toContainText('1');

  await page.goto('/en/cart');
  await page.getByRole('link', { name: 'Checkout' }).click();
  await expect(page).toHaveURL(/\/en\/checkout/);

  await fillContact(page, { name: 'Cali Xasan', phone: '+252612345678' });
  await fillDeliveryAddress(page, { city: 'Mogadishu', landmark: 'Near Bakaara market' });
  await choosePaymentMethod(page, 'EVC Plus', '+252611111111'); // 1111 = push then success

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

  await placeOrder(page);

  await expect(page).toHaveURL(/\/en\/checkout\/pay\//);
  await expect(page.getByRole('heading', { name: 'Confirm on your phone' })).toBeVisible();
  await expect(page).toHaveURL(/\/order\/HH-\d{6}-[A-Z2-7]{5}\/confirmation/, { timeout: 30_000 });

  const orderNumber = (await page.getByTestId('order-number').textContent())?.trim() ?? '';
  expect(orderNumber).toMatch(/^HH-\d{6}-[A-Z2-7]{5}$/);
  await expect(page.getByTestId('payment-state')).toHaveText('Payment received');

  await runFakeInngest(request);
  const messages = await readFakeMessages(request, '+252612345678');
  expect(messages.map((m) => m.templateKey)).toEqual(
    expect.arrayContaining(['ORDER_CONFIRMED', 'PAYMENT_RECEIVED']),
  );
});
