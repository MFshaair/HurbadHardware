import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { repoRoot } from './lib/source-scan';

// `%5F%5Ffake` is the real on-disk name of the Phase 0/4 test-only `__fake` route tree (its
// segment name is percent-encoded, not just its precache manifest entry — see next.config.ts's
// Serwist `exclude` comment); it's never a real storefront page, so it needs no skeleton either.
const IGNORED_TOP_LEVEL = new Set(['api', 'admin', '%5F%5Ffake']);

/**
 * Routes excluded individually, by their path relative to `src/app`. Task 21 found a real
 * Next.js 15.5 conflict, confirmed empirically both ways (adding, then removing, the file and
 * curling the real route each time) and isolated against a worktree at the pre-Task-19 commit to
 * rule out everything else this phase touched: a `loading.tsx` — the page's own sibling, or one
 * on any ancestor segment, since Next's loading state is inherited down the tree until a more
 * specific one overrides it — makes Next insert a route-level Suspense boundary that starts
 * streaming (committing an HTTP 200) before a page further down that throws
 * `notFound()`/`redirect()`/`permanentRedirect()` runs, turning a real 301/404 into a silent 200.
 * Confirmed this does NOT affect a `redirect()` in a parent *layout* (e.g. every `(account)/**`
 * page's own unauthenticated-redirect branch is dead code in practice — the shared layout's
 * identical check already redirects first, before the page or any loading.tsx Suspense boundary
 * is ever reached) — only a control-flow call inside a page component itself is affected, and
 * only the two routes below actually regressed this way when this task gave them a loading.tsx:
 * renamed-product URLs (`(product)/p/[slug]`, whose own body does the redirect) and an
 * inaccessible order's confirmation page (`(checkout)/order/[orderNumber]/confirmation`).
 * Three further cases were investigated the same way and turned out NOT to be this task's doing:
 * `(shop)/[...rest]`, `(shop)/offline` and `(checkout)/checkout/pay/[orderId]` already returned
 * 200 instead of 404 at the pre-Task-19 commit (their ancestors `(shop)/loading.tsx` and
 * `(checkout)/checkout/loading.tsx` already existed), and `(account)/account/orders/
 * [orderNumber]`'s own `notFound()` already returned 200 there even with every loading.tsx this
 * task added removed — so giving all four their own loading.tsx changes nothing either way; see
 * the phase-06 progress note for those pre-existing findings, which are out of this task's scope.
 */
const IGNORED_ROUTES = new Set([
  '[locale]/(product)/p/[slug]',
  '[locale]/(checkout)/order/[orderNumber]/confirmation',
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
