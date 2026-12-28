import { expect, test } from '@playwright/test';
import { readFakeMessages } from '../helpers/fake';

test('F6: notify-me on an out-of-stock variant is sent when staff restock it', async ({ page }, testInfo) => {
  // Anonymous subscription by phone — no sign-in needed, and keeps this test off the shared
  // demo-customer phone that journeys 08/09 sign in as (its 60s resend cooldown, 04 §9). A
  // project-specific phone (same pattern as 04-coupon-loyalty.spec.ts) keeps the desktop and
  // mobile projects' fake messages from accumulating on the same number within one suite run.
  const phone = `+25262222222${testInfo.project.name === 'mobile' ? '1' : '2'}`;
  // Force this variant back to zero stock first: the desktop and mobile projects run this same
  // spec against the same database, so whichever project runs second would otherwise inherit the
  // other project's own successful restock from moments earlier.
  await page.request.post('/__fake/stock', { data: { sku: 'SAM-S25-512-MID', onHand: 0 } });
  await page.goto('/en/p/samsung-galaxy-s25-256gb');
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
