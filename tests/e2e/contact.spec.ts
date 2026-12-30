import { expect, test } from '@playwright/test';

test.describe('contact form (M5)', () => {
  test('submits and confirms', async ({ page }) => {
    await page.goto('/en/contact');
    await page.getByLabel('Full name').fill('Ayaan Hersi');
    await page.getByLabel('Phone').fill('612345678');
    await page.getByLabel('Subject').fill('Warranty question');
    await page.getByLabel('Message').fill('Is the official warranty valid in Kenya?');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByRole('status')).toContainText('your message has been sent');
  });

  test('shows validation errors for a short message', async ({ page }) => {
    await page.goto('/en/contact');
    await page.getByLabel('Full name').fill('Ayaan Hersi');
    await page.getByLabel('Phone').fill('612345678');
    await page.getByLabel('Subject').fill('Hi there');
    await page.getByLabel('Message').fill('short');
    await page.getByRole('button', { name: 'Send message' }).click();
    // Zod 4's real too_small message for a 10-char minimum, not the plan's own "at least 10"
    // wording — confirmed by actually parsing a short string with this schema's own rule.
    await expect(page.getByText(/expected string to have >=10 characters/i)).toBeVisible();
  });

  test('is reachable from the footer and localised', async ({ page }) => {
    await page.goto('/so');
    await page.getByRole('link', { name: 'Nala soo xiriir' }).click();
    await expect(page).toHaveURL(/\/so\/contact$/);
    // nav.stayConnected (the footer's own sr-only heading) happens to share this exact Somali
    // string with nav.contact/contact.title — scope to the page's own <h1>.
    await expect(page.getByRole('heading', { level: 1, name: 'Nala soo xiriir' })).toBeVisible();
  });
});
