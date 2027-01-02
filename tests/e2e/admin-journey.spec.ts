import { expect, test } from '@playwright/test';
import { signInAsAdmin } from './helpers/auth';
import { readFakeMessages, runFakeInngest } from './helpers/fake';

// 12-testing.md §4 journey 9. The admin surface is desktop-only (09-admin.md §4's `g o`/`g p`
// keyboard shortcuts have no mobile equivalent, and nothing in the phase's acceptance checklist
// asks for a mobile admin layout), so this journey only runs on the desktop project.
test('admin: create a product with two variants and an image, publish it, restock it and moderate a review', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'admin is a desktop-only surface');
  // A unique suffix per run so a re-run (no DB reset in between, e.g. two local `pnpm test:e2e`
  // runs in a row) doesn't collide on this product's slug/SKU from a previous run.
  const runId = Date.now().toString(36);
  const productName = `E2E Test Phone ${runId}`;
  const sku = `E2E-PH-${runId}`;
  const slug = `e2e-test-phone-${runId}`;

  await signInAsAdmin(page);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  // Keyboard shortcut: g then p goes to products.
  await page.keyboard.press('g');
  await page.keyboard.press('p');
  await expect(page).toHaveURL(/\/admin\/products$/);

  await page.getByRole('link', { name: 'New product' }).click();
  await page.getByLabel('Name (EN)').fill(productName);
  await page.getByLabel('Name (SO)').fill('Taleefanka E2E');
  await page.getByLabel('Parent SKU').fill(sku);
  await page.getByLabel('Category').click();
  await page.getByRole('option').first().click();

  await page.getByRole('tab', { name: 'Variants' }).click();
  await page.getByRole('button', { name: 'Add axis' }).click();
  await page.getByLabel('Axis 1 key').fill('storage');
  await page.getByLabel('Axis 1 English label').fill('Storage');
  await page.getByLabel('Axis 1 Somali label').fill('Kaydka');
  for (const [i, value] of [
    ['128gb', '128 GB'],
    ['256gb', '256 GB'],
  ].entries()) {
    await page.getByRole('button', { name: 'Add value' }).click();
    await page.getByLabel(`Axis 1 value ${i + 1}`, { exact: true }).fill(value[0]!);
    await page.getByLabel(`Axis 1 value ${i + 1} English label`).fill(value[1]!);
    await page.getByLabel(`Axis 1 value ${i + 1} Somali label`).fill(value[1]!);
  }
  await page.getByRole('button', { name: 'Regenerate variant matrix' }).click();
  await page.getByLabel('Price for variant 1', { exact: true }).fill('29900');
  await page.getByLabel('Price for variant 2', { exact: true }).fill('34900');

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Product saved')).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/products\/(?!new$)[a-z0-9]+$/);
  const productUrl = page.url();

  // Media: upload through the fake storage presign flow.
  await page.getByRole('tab', { name: 'Media' }).click();
  await page.getByLabel('Upload product images').setInputFiles('tests/fixtures/images/sample-800x600.png');
  await expect(page.getByLabel('Alt text for image 1')).toBeVisible();
  await page.getByLabel('Alt text for image 1').fill('Front view');

  // Specifications then publish.
  await page.getByRole('tab', { name: 'Specifications' }).click();
  const requiredSelect = page.getByLabel(/\*$/).first();
  if (await requiredSelect.isVisible()) {
    await requiredSelect.click();
    await page.getByRole('option').first().click();
  }
  await page.getByRole('tab', { name: 'General' }).click();
  await page.getByLabel('Status').click();
  await page.getByRole('option', { name: 'Active' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Product saved')).toBeVisible();

  // The product appears on the storefront.
  await page.goto(`/en/search?q=${encodeURIComponent(productName)}`);
  await expect
    .poll(
      async () => {
        if (
          !(await page
            .getByText(productName, { exact: true })
            .isVisible()
            .catch(() => false))
        ) {
          await page.reload();
        }
        return page
          .getByText(productName, { exact: true })
          .isVisible()
          .catch(() => false);
      },
      { timeout: 15_000, intervals: [1_000] },
    )
    .toBe(true);

  // Stock 0 → 5 fires the back-in-stock notification for a subscriber.
  await page.goto(`/en/p/${slug}`);
  await page.getByRole('button', { name: /Notify me/i }).click();
  await page.getByLabel(/Phone/i).fill('+252612345678');
  await page
    .getByRole('button', { name: /Notify me|Subscribe/i })
    .last()
    .click();

  await page.goto(`/admin/inventory?q=${sku}`);
  await page.getByRole('button', { name: 'Adjust' }).first().click();
  await page.getByLabel('Delta (negative removes stock)').fill('5');
  await page.getByRole('button', { name: 'Apply adjustment' }).click();
  await expect(page.getByText(/on hand 0 → 5/)).toBeVisible();

  // There is no Inngest Dev Server in e2e to pick up the inventory/restocked event; drain it directly.
  await runFakeInngest(request);
  const messages = await readFakeMessages(request, '+252612345678');
  expect(messages.map((m) => m.templateKey)).toContain('BACK_IN_STOCK');

  // Moderate a review.
  await page.goto('/admin/reviews');
  const firstApprove = page.getByRole('button', { name: 'Approve' }).first();
  if (await firstApprove.isVisible()) {
    await firstApprove.click();
    await expect(page.getByText('Review approved')).toBeVisible();
  }

  // The audit log recorded the product create.
  await page.goto('/admin/audit?entityType=Product');
  await expect(page.getByText('CREATE').first()).toBeVisible();
  await page.goto(productUrl);
  await expect(page.getByRole('heading', { name: productName })).toBeVisible();
});
