import { expect, test } from '@playwright/test';

test('journey: public tracking by order number and phone shows the timeline', async ({ page }) => {
  // The seed ships one DELIVERED demo order for +252612345678; read its number from the fake fixture endpoint.
  const res = await page.request.get('/__fake/seed-order?phone=%2B252612345678');
  const { orderNumber } = (await res.json()) as { orderNumber: string };

  await page.goto('/en/track');
  await page.getByLabel('Order number').fill(orderNumber);
  await page.getByLabel('Phone').fill('+252612345678');
  await page.getByRole('button', { name: 'Track order' }).click();

  await expect(page.getByRole('heading', { name: 'Order status' })).toBeVisible();
  await expect(page.getByText(orderNumber)).toBeVisible();
  await expect(page.getByText('+2526****678')).toBeVisible();
  await expect(page.getByRole('listitem')).not.toHaveCount(0);
});

test('journey negative: a wrong phone reveals nothing', async ({ page }) => {
  const res = await page.request.get('/__fake/seed-order?phone=%2B252612345678');
  const { orderNumber } = (await res.json()) as { orderNumber: string };
  await page.goto('/en/track');
  await page.getByLabel('Order number').fill(orderNumber);
  await page.getByLabel('Phone').fill('+252700000000');
  await page.getByRole('button', { name: 'Track order' }).click();
  await expect(page.getByText('We could not find that order.')).toBeVisible();
});
