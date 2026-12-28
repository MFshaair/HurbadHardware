import { expect, test } from '@playwright/test';
import { readFakeMessages } from '../helpers/fake';

test('F6: notify-me on an out-of-stock variant is sent when staff restock it', async ({ page }) => {
  // Anonymous subscription by phone — no sign-in needed, and keeps this test off the shared
  // demo-customer phone that journeys 08/09 sign in as (its 60s resend cooldown, 04 §9).
  const phone = '+252622222222';
  await page.goto('/en/p/samsung-galaxy-s25-256gb');
  // The seed ships the 512 GB variant at zero stock everywhere; selecting it surfaces the dialog.
  await page.getByRole('radio', { name: '512gb' }).click();

  await page.getByRole('button', { name: 'Notify me' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Phone number').fill(phone);
  await dialog.getByRole('button', { name: 'Notify me' }).click();
  await expect(page.getByText('Done — we will let you know.')).toBeVisible();

  await page.request.post('/__fake/restock', { data: { slug: 'samsung-galaxy-s25-256gb', quantity: 5 } });

  await expect
    .poll(
      async () =>
        (await readFakeMessages(page.request, phone)).filter((m) => m.templateKey === 'BACK_IN_STOCK').length,
      { timeout: 15_000 },
    )
    .toBe(1);
});
