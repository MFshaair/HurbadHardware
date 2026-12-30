import { expect, test } from '@playwright/test';

test.describe('journey 12 — PWA', () => {
  test('serves a valid manifest with icons', async ({ request }) => {
    const res = await request.get('/manifest.webmanifest');
    expect(res.status()).toBe(200);
    const manifest = (await res.json()) as {
      name: string;
      display: string;
      icons: { src: string; sizes: string }[];
    };
    expect(manifest.name).toBe('Hurbad Hardware');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.map((i) => i.sizes)).toContain('512x512');

    for (const icon of manifest.icons) {
      const iconRes = await request.get(icon.src);
      expect(iconRes.status(), `${icon.src} must be served`).toBe(200);
      expect(iconRes.headers()['content-type']).toContain('image/png');
    }
  });

  test('the home page links the manifest', async ({ page }) => {
    await page.goto('/en');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest\.webmanifest/);
  });

  test('the service worker registers and activates', async ({ page }) => {
    await page.goto('/en');
    const scope = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return reg.scope;
    });
    expect(scope).toContain('/');
    const scriptOk = await page.evaluate(async () => (await fetch('/sw.js')).ok);
    expect(scriptOk).toBe(true);
  });

  test('the offline page is reachable and renders both languages on the one page', async ({ page }) => {
    // RECONCILIATION.md F6: a single /en/offline page carries both languages' copy, since the
    // service worker's hardcoded fallback (src/app/sw.ts) can't resolve the visitor's locale from
    // cache during an outage. /so/offline is intentionally not a working page (src/app/[locale]/
    // (shop)/offline/page.tsx guards with notFound() for any locale other than 'en').
    const res = await page.goto('/en/offline');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Internet ma jirto' })).toBeVisible();

    // A statically-generated page that calls notFound() is self-hosted by `next start` with a
    // 200 status (confirmed empirically — Next's own not-found rendering doesn't change the HTTP
    // status code outside platforms with a dedicated 404 handler), so the real, reliable signal
    // that the guard fired is the absence of the offline copy, not the response status.
    await page.goto('/so/offline');
    await expect(page.getByRole('heading', { name: 'Internet ma jirto' })).not.toBeVisible();
  });

  test('a cached page still renders after the network is cut', async ({ page, context }) => {
    await page.goto('/en');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await context.setOffline(true);
    await page.goto('/en');
    await expect(page.locator('body')).toContainText(/Hurbad/i);
    await context.setOffline(false);
  });
});
