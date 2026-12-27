import type { Page } from '@playwright/test';

interface FakeMessage {
  to: string;
  vars: Record<string, string | number>;
  sentAt: string;
}

/** Phase 0 helper: requests an OTP, reads it from /__fake/messages, submits it (PROVIDER_MODE=fake). */
export async function signInByOtp(page: Page, phone: string): Promise<void> {
  await page.goto('/en/sign-in');
  await page.getByLabel('Phone number').fill(phone);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByText('Enter the 6-digit code').waitFor();

  const res = await page.request.get(`/__fake/messages?to=${encodeURIComponent(phone)}`);
  const messages = (await res.json()) as FakeMessage[];
  const last = messages.at(-1);
  if (!last) throw new Error(`No fake OTP message found for ${phone}`);
  const code = String(last.vars.code);

  await page.getByLabel('Enter the 6-digit code 1').fill(code);
  await page.getByRole('button', { name: 'Verify and sign in' }).click();
  await page.getByText('Enter the 6-digit code').waitFor({ state: 'detached' });
}
