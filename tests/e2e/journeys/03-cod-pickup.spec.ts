import { expect, test } from '@playwright/test';
import {
  addFirstProductToCart,
  choosePaymentMethod,
  choosePickup,
  fillContact,
  placeOrder,
} from '../helpers/checkout';
import { driveOrderAsStaff } from '../helpers/fake';

test('journey 3 — Uganda pickup with cash on delivery, captured by staff at collection', async ({
  page,
  request,
  context,
}) => {
  await context.addCookies([
    { name: 'hh_country', value: 'UG', url: 'http://localhost:3000' },
    { name: 'hh_currency', value: 'UGX', url: 'http://localhost:3000' },
  ]);

  // The default product (Galaxy S25) is only stocked at the SO/KE warehouses; the Tab A9+ is
  // also stocked at KLA (Uganda), which this journey's pickup/COD flow needs.
  await addFirstProductToCart(page, 'samsung-galaxy-tab-a9-plus');
  // Go via the cart page and its own "Checkout" link, as every other journey does — a direct
  // page.goto('/en/checkout') can race ahead of the add-to-cart mutation's own cookie commit.
  await page.goto('/en/cart');
  await page.getByRole('link', { name: 'Checkout' }).click();
  await expect(page).toHaveURL(/\/en\/checkout/);
  await fillContact(page, { name: 'Namubiru Sarah', phone: '+256701234567' });
  await choosePickup(page, 'Kampala');
  await choosePaymentMethod(page, 'Cash on Delivery'); // seeded PaymentMethodConfig.displayNameEn
  await placeOrder(page);

  await expect(page).toHaveURL(/\/order\/HH-\d{6}-[A-Z2-7]{5}\/confirmation/, { timeout: 30_000 });
  const orderNumber = (await page.getByTestId('order-number').textContent())?.trim() ?? '';
  await expect(page.getByTestId('payment-state')).toHaveText('Pay when you collect or receive your order.');

  await driveOrderAsStaff(request, { orderNumber, to: 'PROCESSING' });
  await driveOrderAsStaff(request, { orderNumber, captureCod: true, to: 'DELIVERED' });

  await page.reload();
  await expect(page.getByTestId('payment-state')).toHaveText('Payment received');
  await expect(page.getByRole('link', { name: 'Download invoice' })).toBeVisible();
});
