import { closeSync, existsSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import { test as base, type Browser } from '@playwright/test';
import { signInByOtp } from './auth';

const DEMO_CUSTOMER_PHONE = '+252612345678';
const AUTH_DIR = path.join(process.cwd(), 'tests/e2e/.auth');
const STATE_FILE = path.join(AUTH_DIR, 'demo-customer.json');
const LOCK_FILE = path.join(AUTH_DIR, 'demo-customer.lock');

/**
 * Signs in the seeded demo customer once for the whole run and caches the storage state on disk.
 * Journeys 08 and 09 both need this account; requesting a fresh OTP per spec file would race the
 * 60s per-phone resend cooldown (04 §9) across Playwright's parallel workers. The lock file is an
 * OS-level mutex (`wx` is an atomic exclusive create, even across processes): whichever worker
 * creates it signs in for real, every other one just waits for the state file it writes.
 */
async function ensureSignedIn(browser: Browser, baseURL: string): Promise<string> {
  mkdirSync(AUTH_DIR, { recursive: true });
  let gotLock = false;
  try {
    closeSync(openSync(LOCK_FILE, 'wx'));
    gotLock = true;
  } catch {
    gotLock = false;
  }

  if (gotLock) {
    const page = await browser.newPage({ baseURL });
    await signInByOtp(page, DEMO_CUSTOMER_PHONE);
    await page.context().storageState({ path: STATE_FILE });
    await page.close();
    return STATE_FILE;
  }

  for (let i = 0; i < 150; i += 1) {
    if (existsSync(STATE_FILE)) return STATE_FILE;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('Timed out waiting for the cached demo-customer sign-in');
}

export const test = base.extend({
  storageState: async ({ browser, baseURL }, use) => {
    const file = await ensureSignedIn(browser, baseURL ?? 'http://localhost:3000');
    await use(file);
  },
});

export { expect } from '@playwright/test';
export { DEMO_CUSTOMER_PHONE };
