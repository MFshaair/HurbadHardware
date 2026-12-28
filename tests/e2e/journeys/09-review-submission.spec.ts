import { expect as baseExpect, test as baseTest } from '@playwright/test';
import { test as authedTest } from '../helpers/demo-customer-auth';

authedTest(
  'F7: a customer with a delivered order can submit a review that awaits moderation',
  async ({ page }) => {
    // The desktop and mobile projects both run this same spec against the same database; clear
    // any review this demo customer already left on this product so submission isn't rejected.
    await page.request.post('/__fake/reset-reviews', {
      data: { phone: '+252612345678', slug: 'samsung-galaxy-s25-256gb' },
    });
    await page.goto('/en/p/samsung-galaxy-s25-256gb');
    await page.getByRole('tab', { name: 'Reviews' }).click();
    await page.getByRole('radio', { name: '5 stars' }).click();
    await page.getByLabel('Title (optional)').fill('Excellent phone');
    await page
      .getByLabel('Your review')
      .fill('The battery easily lasts two days and the camera is very sharp in low light.');
    await page.getByRole('button', { name: 'Submit review' }).click();
    await baseExpect(page.getByRole('status')).toContainText(
      'Thank you! Your review will appear once our team approves it.',
    );
    // PENDING reviews are not public yet
    await page.reload();
    await page.getByRole('tab', { name: 'Reviews' }).click();
    await baseExpect(page.getByText('Excellent phone')).toHaveCount(0);
  },
);

baseTest('a signed-out visitor is asked to sign in instead of seeing the form', async ({ page }) => {
  await page.goto('/en/p/samsung-galaxy-s25-256gb');
  await page.getByRole('tab', { name: 'Reviews' }).click();
  await baseExpect(
    page.getByText('Sign in to write a review.').getByRole('link', { name: 'Sign in' }),
  ).toBeVisible();
  await baseExpect(page.getByRole('button', { name: 'Submit review' })).toHaveCount(0);
});
