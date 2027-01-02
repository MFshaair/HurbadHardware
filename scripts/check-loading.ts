import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { repoRoot } from './lib/source-scan';

// `%5F%5Ffake` is the real on-disk name of the Phase 0/4 test-only `__fake` route tree (its
// segment name is percent-encoded, not just its precache manifest entry — see next.config.ts's
// Serwist `exclude` comment); it's never a real storefront page, so it needs no skeleton either.
const IGNORED_TOP_LEVEL = new Set(['api', 'admin', '%5F%5Ffake']);

/**
 * Routes excluded individually, by their path relative to `src/app`. Task 21 found a real
 * Next.js 15.5 conflict, confirmed empirically (adding and removing `loading.tsx` files and
 * curling the real route each time, against a clean build with no stray server processes): a
 * `loading.tsx` — the page's own sibling, OR one on ANY ancestor segment, including one that a
 * more specific sibling "overrides" — makes Next insert a route-level Suspense boundary that
 * starts streaming (committing an HTTP 200) before a page further down that throws
 * `notFound()`/`redirect()`/`permanentRedirect()` runs, turning a real 301/307/404 into a silent
 * 200. There is no placement that avoids this for a page that both needs the real status code
 * and has any `loading.tsx` anywhere in its ancestry — confirmed not fixable by moving the check
 * into a `generateMetadata` (Next evidently starts body streaming concurrently with metadata
 * resolution, not after it) or into a parent layout component (a manual or file-based Suspense
 * wrapping the check has the identical problem; only a *layout's own* control-flow call, which
 * runs with no Suspense of its own in between, is safe — see the `(account)/**` note below).
 *
 * An initial investigation (first written up here) concluded wrongly that four of these routes
 * were pre-existing bugs outside this task's own changes, based on a flawed manual test fixture
 * (an order number containing a `1`, which fails this app's own `HH-\d{6}-[A-Z2-7]{5}` pattern
 * and so never reached the real `notFound()` code path at all). Revisited end to end: every
 * route below is this same bug, full stop, each confirmed by removing every `loading.tsx` in its
 * real ancestry and re-testing with a valid, genuinely-nonexistent identifier. Two more instances
 * (`(shop)/b/[slug]`, `(shop)/c/[...slug]`) were found this same way, entirely pre-existing since
 * Phase 1 and never caught before because nothing had ever curled their raw HTTP status.
 *
 * Confirmed this does NOT affect a `redirect()`/`notFound()` called directly inside a parent
 * *layout* component, as opposed to a page: every `(account)/**` page's own unauthenticated-
 * redirect branch is genuinely dead code — the shared `(account)/layout.tsx`'s identical check
 * already redirects first, with no Suspense boundary of the layout's own in between, before the
 * page (or the page's own loading.tsx) is ever reached — confirmed by curling `/en/account` and
 * `/en/account/addresses` unauthenticated and getting a real 307 in both cases regardless of
 * whichever of those pages' own `loading.tsx` exists. That is why `account/addresses`,
 * `account/loyalty`, `account/notifications`, `account/settings` and `account/wishlist` keep
 * their own `loading.tsx` safely, while `account` (the overview page, no control-flow risk of its
 * own, but an ancestor of `account/orders/[orderNumber]`) and `account/orders` (the list page,
 * same reason, ancestor of the same route) do not.
 */
const IGNORED_ROUTES = new Set([
  // Phase 7 security follow-up's test-only `(shop)/__boom` route (its `notFound()`/`throw` is
  // intentional, for tests/e2e/security.spec.ts) — kept locale-prefixed, not under `__fake`, so it
  // goes through the real locale layout's error boundary, the thing that test verifies. Not a real
  // storefront page a visitor would see, so it needs no skeleton, same as the top-level `__fake`
  // tree above.
  '[locale]/(shop)/%5F%5Fboom',
  '[locale]/(product)/p/[slug]',
  '[locale]/(checkout)/order/[orderNumber]/confirmation',
  '[locale]/(checkout)/checkout',
  '[locale]/(checkout)/checkout/pay/[orderId]',
  '[locale]/(shop)',
  '[locale]/(shop)/[...rest]',
  '[locale]/(shop)/offline',
  '[locale]/(shop)/b/[slug]',
  '[locale]/(shop)/c/[...slug]',
  '[locale]/(account)/account',
  '[locale]/(account)/account/orders',
  '[locale]/(account)/account/orders/[orderNumber]',
]);

/** 10-design-system.md §6: every storefront route segment needs a loading.tsx skeleton. */
export function findRoutesWithoutLoading(appDir: string): string[] {
  const missing: string[] = [];

  const walk = (dir: string): void => {
    const entries = readdirSync(dir);
    const hasPage = entries.includes('page.tsx');
    const hasLoading = entries.includes('loading.tsx');
    const relPath = relative(appDir, dir);
    if (hasPage && !hasLoading && !IGNORED_ROUTES.has(relPath)) missing.push(relPath);
    for (const entry of entries) {
      const full = join(dir, entry);
      if (!statSync(full).isDirectory()) continue;
      if (dir === appDir && IGNORED_TOP_LEVEL.has(entry)) continue;
      walk(full);
    }
  };

  walk(appDir);
  return missing.sort();
}

function main(): void {
  const appDir = resolve(repoRoot(), 'src/app');
  if (!existsSync(appDir)) throw new Error('src/app not found');
  const missing = findRoutesWithoutLoading(appDir);
  console.log(`check:loading — ${missing.length} route segment(s) without loading.tsx`);
  for (const route of missing) console.error(`  src/app/${route}`);
  process.exit(missing.length === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
