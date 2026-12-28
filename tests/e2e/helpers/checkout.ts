import { expect, type Page } from '@playwright/test';

export async function addFirstProductToCart(page: Page, slug = 'samsung-galaxy-s25-256gb'): Promise<void> {
  await page.goto(`/en/p/${slug}`);
  // A fresh browser context has no hh_cart cookie yet, so this first request's own
  // middleware-issued cookie needs a moment to fully settle before the add-to-cart mutation —
  // otherwise it can race ahead and write the cart row under a different token than the one the
  // browser ends up actually sending on the next navigation (confirmed by direct cookie/DB
  // inspection: without this wait, the add succeeds and the row exists, but under a token the
  // browser never settles on).
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByTestId('cart-badge-count').first()).toContainText('1');
}

export async function fillContact(
  page: Page,
  o: { name: string; phone: string; email?: string; whatsappOptIn?: boolean },
): Promise<void> {
  await page.getByLabel('Full name').fill(o.name);
  await page.getByLabel('Phone number').fill(o.phone);
  if (o.email !== undefined) await page.getByLabel('Email (optional)').fill(o.email);
  if (o.whatsappOptIn === false) await page.getByRole('checkbox', { name: /WhatsApp/ }).uncheck();
  await page.getByRole('button', { name: 'Continue to delivery' }).click();
}

export async function fillDeliveryAddress(
  page: Page,
  o: { city: string; landmark: string; fullName?: string; phone?: string },
): Promise<void> {
  await page.getByRole('radio', { name: 'Delivery' }).check();
  if (await page.getByRole('radio', { name: 'Use a new address' }).isVisible()) {
    await page.getByRole('radio', { name: 'Use a new address' }).check();
  }
  if (o.fullName !== undefined) await page.getByLabel('Full name').last().fill(o.fullName);
  if (o.phone !== undefined) await page.getByLabel('Phone number').last().fill(o.phone);
  await page.getByLabel('City').selectOption(o.city);
  await page.getByLabel('Nearest landmark').fill(o.landmark);
  await page.getByRole('button', { name: 'Continue to payment' }).click();
}

export async function choosePickup(page: Page, locationName: string): Promise<void> {
  await page.getByRole('radio', { name: 'Pick up from the store' }).check();
  await page.getByRole('radio', { name: new RegExp(locationName) }).check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
}

export async function choosePaymentMethod(page: Page, label: string, payerPhone?: string): Promise<void> {
  await page.getByRole('radio', { name: new RegExp(label) }).check();
  if (payerPhone !== undefined) await page.getByLabel('Phone number to pay from').fill(payerPhone);
  await page.getByRole('button', { name: 'Continue to review' }).click();
}

export async function placeOrder(page: Page): Promise<void> {
  await expect(page.getByTestId('total-charged')).toBeVisible();
  await page.getByTestId('place-order').click();
}
