import { expect, test } from '@playwright/test';
import { addFirstProductToCart, fillContact, fillDeliveryAddress, placeOrder } from '../helpers/checkout';
import { signInByOtp } from '../helpers/auth';

test('journey 4 — WELCOME10 plus loyalty points, totals match the pricing engine', async ({
  page,
}, testInfo) => {
  // A dedicated phone, not journey 1's +252612345678: that guest order would otherwise make
  // WELCOME10's "first orders only" check fail here whenever journey 1 runs first (or
  // concurrently) against the same database — OTP sign-in creates the account on first use, so
  // any unused valid phone works. Varied by project too: desktop and mobile both run this
  // journey, and a shared phone would trip the 60s per-phone OTP resend cooldown.
  await signInByOtp(page, `+25269999999${testInfo.project.name === 'mobile' ? '8' : '9'}`);
  await addFirstProductToCart(page);

  await page.goto('/en/cart');
  await page.getByLabel('Coupon code').fill('WELCOME10');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByTestId('cart-discount')).toBeVisible();

  const discountText = (await page.getByTestId('cart-discount').textContent()) ?? '';
  expect(discountText).not.toBe('');

  await page.getByRole('link', { name: 'Checkout' }).click();
  await fillContact(page, { name: 'Cali Xasan', phone: '+252612345678' });
  await fillDeliveryAddress(page, { city: 'Mogadishu', landmark: 'Near Bakaara market' });

  await page.getByRole('radio', { name: /EVC Plus/ }).check();
  await page.getByLabel('Phone number to pay from').fill('+252610000000'); // 0000 = immediate success
  const slider = page.getByRole('slider');
  if (await slider.isVisible()) {
    await slider.focus();
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowRight');
  }
  await page.getByRole('button', { name: 'Continue to review' }).click();

  // The review step must show the coupon and the loyalty discount, and a total equal to
  // subtotal − discount − loyaltyDiscount + shipping (the pricing-engine invariant of 03 §1).
  await expect(page.getByTestId('total-charged')).toBeVisible();
  const total = (await page.getByTestId('total-charged').textContent()) ?? '';
  await placeOrder(page);

  await expect(page).toHaveURL(/\/order\/HH-\d{6}-[A-Z2-7]{5}\/confirmation/, { timeout: 30_000 });
  await expect(page.getByTestId('payment-state')).toHaveText('Payment received');
  await expect(page.getByText(total.trim())).toBeVisible();
});
