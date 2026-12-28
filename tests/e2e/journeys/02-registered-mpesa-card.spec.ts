import { expect, test } from '@playwright/test';
import {
  addFirstProductToCart,
  choosePaymentMethod,
  fillContact,
  fillDeliveryAddress,
  placeOrder,
} from '../helpers/checkout';
import { driveOrderAsStaff } from '../helpers/fake';
import { signInByOtp } from '../helpers/auth';

test('journey 2 — M-Pesa fails, the customer retries with a card and cancellation closes after PROCESSING', async ({
  page,
  request,
  context,
}, testInfo) => {
  await context.addCookies([
    { name: 'hh_country', value: 'KE', url: 'http://localhost:3000' },
    { name: 'hh_currency', value: 'KES', url: 'http://localhost:3000' },
  ]);
  // The desktop and mobile projects both run this journey; a shared phone would trip the 60s
  // per-phone OTP resend cooldown when the two run close together. Vary the last digit by project.
  const phone = `+25471234567${testInfo.project.name === 'mobile' ? '9' : '8'}`;
  await signInByOtp(page, phone);

  await addFirstProductToCart(page);
  // Go via the cart page and its own "Checkout" link, as journeys 1 and 3 do — a direct
  // page.goto('/en/checkout') can race ahead of the add-to-cart mutation's own cookie commit.
  await page.goto('/en/cart');
  await page.getByRole('link', { name: 'Checkout' }).click();
  await expect(page).toHaveURL(/\/en\/checkout/);
  await fillContact(page, { name: 'Wanjiru Kamau', phone });
  await fillDeliveryAddress(page, {
    city: 'Nairobi',
    landmark: 'Opposite Sarit Centre',
    fullName: 'Wanjiru Kamau',
    phone,
  });
  await choosePaymentMethod(page, 'M-Pesa', '+254712222222'); // 2222 = push then failure
  await placeOrder(page);

  await expect(page.getByRole('heading', { name: 'The payment did not go through' })).toBeVisible({
    timeout: 30_000,
  });

  await page.getByRole('button', { name: 'Choose another method' }).click();
  await page.getByRole('radio', { name: /Visa \/ Mastercard/ }).check();
  await page.getByRole('button', { name: 'Try again' }).click();

  await expect(page.getByTestId('fake-checkout-title')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('fake-pay').click();

  await expect(page).toHaveURL(/\/order\/HH-\d{6}-[A-Z2-7]{5}\/confirmation/, { timeout: 30_000 });
  const orderNumber = (await page.getByTestId('order-number').textContent())?.trim() ?? '';
  await expect(page.getByTestId('payment-state')).toHaveText('Payment received');
  await expect(page.getByRole('button', { name: 'Cancel this order' })).toBeVisible();

  await driveOrderAsStaff(request, { orderNumber, to: 'PROCESSING' });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Cancel this order' })).toHaveCount(0);

  await page.goto('/en/account/orders');
  await expect(page.getByText(orderNumber)).toBeVisible();
});
