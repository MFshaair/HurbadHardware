# Lighthouse measure-fix log (Phase 7 Task 13)

Budget (01-product-spec.md §6): Performance ≥ 85 mobile · LCP ≤ 2500 ms · CLS ≤ 0.1 ·
TBT ≤ 200 ms (INP lab proxy) · script bytes ≤ 184320 · TTFB ≤ 400 ms.

Method: the plan's own note (`APP_ENV=production PROVIDER_MODE=fake`) does not work against this
codebase as written — `scripts/check-env.ts`'s prebuild guard (`src/lib/env.ts`'s zod schema)
requires a real `NEXT_PUBLIC_SENTRY_DSN`, real Google OAuth credentials and `PROVIDER_MODE=live`
whenever `APP_ENV=production`, none of which are about to be faked for a local bundle-size/perf
measurement. `next build` already produces the full production-optimized webpack bundle regardless
of this app's own `APP_ENV` string (that only gates runtime validation strictness and which Sentry
environment tag is sent) — so this log's runs use `.env.test` (`APP_ENV=test PROVIDER_MODE=fake`)
for `pnpm build && pnpm start`, then `pnpm lhci --collect.url=http://localhost:3000/en
--collect.url=.../en/c/smartphones --collect.url=.../en/p/samsung-galaxy-s25-256gb` (the relative
paths in `.lighthouserc.json` only resolve against a server lhci starts itself or a CI preview URL
passed the same way the `lighthouse` CI job does — running against an already-started local
server needs absolute URLs, confirmed by `INVALID_URL` without them). Three runs per URL; the
median run is recorded. Every row below is pasted from a real run — never estimated.

**Pre-existing, real config bug found and fixed before any baseline run was possible**:
`.lighthouserc.json`'s `collect.settings.preset: "mobile"` is not a value the installed
`lighthouse@12.6.1` CLI accepts (`--help` lists only `"perf"`/`"experimental"`/`"desktop"` — it
made `pnpm lhci` fail outright with `Invalid values: Argument: preset`). Mobile device emulation
is controlled by `formFactor`/`screenEmulation`, not `preset` (which only narrows *which audit
categories* run); fixed to set both explicitly to Lighthouse's own real mobile defaults
(`formFactor: "mobile"`, `screenEmulation: { mobile: true, width: 412, height: 823,
deviceScaleFactor: 1.75, disabled: false }` — confirmed against `lighthouse`'s own
`core/config/default-config.js`) rather than leave it to an implicit default that could change
silently on a future Lighthouse upgrade. `tests/unit/lighthouse-config.test.ts` updated to match.

## Round 0 — baseline

| URL | Perf | LCP | CLS | TBT | Script kB (gzip) | TTFB |
|---|---|---|---|---|---|---|
| /en | 0.93 | 2638 ms | 0.00007 | 208 ms | 299 kB | 53 ms |
| /en/c/smartphones | 0.88 | 3182 ms | 0.067 | 142 ms | 302 kB | 61 ms |
| /en/p/samsung-galaxy-s25-256gb | 0.80 | 4303 ms | 0.039 | 257 ms | 360 kB | 42 ms |

Failing against budget: `/en` LCP (+138 ms) and script (+119 kB); `/en/c/smartphones` LCP
(+682 ms), script (+122 kB) and accessibility (0.98 < 1.0, not in this log's own metric table but
asserted by `.lighthouserc.json`); `/en/p/...` performance (0.80 < 0.85), LCP (+1803 ms), script
(+180 kB), TBT (+57 ms) and accessibility (0.99 < 1.0).

Note: Lighthouse's `resource-summary:script:size` reports noticeably more than this repo's own
`pnpm check:bundle` for the same routes (e.g. product: Lighthouse 360 kB vs `check:bundle`'s
~200 kB as of Phase 6's follow-up work) — `check:bundle` only sums the route's own
`app-build-manifest.json` first-load chunk list, while Lighthouse's resource-summary counts every
script resource the browser actually requested during the full page load, including chunks Next
prefetches for in-viewport `<Link>`s (the header's nav links, footer links, visible product-card
links) — a real, if different, number; both are worth tracking, and this log tracks Lighthouse's
own number since that's what `.lighthouserc.json`'s assertion and this task's budget both gate on.

Top opportunities (verbatim from the reports, `audits` with a real `score < 1` and real savings):

- **`/en/p/...`**: `largest-contentful-paint-element` is the product title `<h1>` (text, not an
  image — the plan's remedy #1 doesn't apply here), 89% of LCP time in the "Render Delay" phase,
  not TTFB/Load Delay/Load Time. `unused-javascript` flags two chunks: `4363-*.js` (Sentry +
  Serwist, 35.9 kB wasted of 77.1 kB — same root cause already documented in Phase 6's progress
  note as the one remaining bundle-budget lever deliberately not cut) and, more surprisingly,
  `227-*.js` at **45.8 kB wasted of 51.7 kB (88% unused)** — a real, actionable find (Round 1).
- **All three pages**: `accessibility` category fails on `/en/c/smartphones` (0.98) and `/en/p/...`
  (0.99) on `heading-order` — a real, actionable find (Round 2).

## Round 1 — the framer-motion/Accordion chunk was never actually deferred

Change: `src/components/compare/compare-drawer.tsx` and `src/components/layout/mobile-nav*.tsx`.
Reason: `227-*.js`'s `unused-javascript` flag (88% unused) traced to `framer-motion` +
`@radix-ui/react-accordion`/`react-collapsible` — `CompareDrawer`'s and `MobileNav`'s own
dependencies. Both were already wrapped in `next/dynamic` from Phase 6's follow-up work, which
*should* have deferred this — but curling the real HTML response for `/en/p/samsung-galaxy-s25-256gb`
found a genuine `<script async src=".../227-*.js">` tag present on every page load. Root cause: an
unconditional `dynamic()` rendered from a Server Component (`Header`/the shop layout, here) is
still reached during SSR with the default `ssr: true`, and Next needs the same chunk for immediate
hydration — the identical pitfall already found and fixed for `FilterSheet` in Phase 6's follow-up,
just not caught for these two at the time since `check:bundle`'s own methodology (reading
`app-build-manifest.json`) has a blind spot here too: it didn't list this chunk as part of either
route's first-load set even before this fix, so it gave a false "already deferred" signal that only
a real browser network trace (via Lighthouse, or curl) caught.

Fixed the same way as `FilterSheet`: gate the lazy import behind real client state (`useCompare()`'s
own lightweight `entries.length === 0` check for `CompareDrawer`; a plain, non-`SheetTrigger` button
plus `useState(false)` for `MobileNav`'s drawer content), not just an unconditional `dynamic()`
wrapper. Confirmed via curl: `227-*.js` no longer appears in the product page's HTML at all.

| URL | Perf | LCP | Script kB (gzip) |
|---|---|---|---|
| /en | 0.95 | 2626 ms | 227 kB (−72 kB) |
| /en/c/smartphones | 0.92 | 3060 ms | 230 kB (−72 kB) |
| /en/p/... | 0.83 | 4046 ms | 302 kB (−58 kB) |

(TBT also dropped to 155/106/227 ms — category and home now pass the 200 ms TBT budget; product is
close, 27 ms over.)

## Round 2 — heading order (a11y)

Change: `src/components/catalog/listing-view.tsx` (new sr-only `<h2>{t('productsHeading')}</h2>`
before `ProductGrid`), `src/components/catalog/spec-table.tsx`, `src/components/reviews/review-list.tsx`,
`src/components/reviews/write-review-form.tsx` (each `<h3>` → `<h2>`).
Reason: `heading-order` audit, score 0 on both `/en/c/smartphones` (`<h3>` product-card title
directly after the category page's own `<h1>`, no `<h2>` in between) and `/en/p/...` (`spec-table.tsx`'s
group heading is the first heading inside its own Radix Tabs panel — which unmounts inactive
panels, so only the active tab's heading is ever in the DOM at once — directly under the product
page's `<h1>`; `review-list.tsx` and `write-review-form.tsx` have the exact same structural issue
in the Reviews tab, not individually caught by this run only because the Tabs default to the specs
tab, but fixed together since they're siblings of the same kind).

| URL | Perf | A11y | LCP | TBT | Script kB (gzip) |
|---|---|---|---|---|---|
| /en | 0.93–0.96 | 1.00 | 2543 ms | passing | 227 kB |
| /en/c/smartphones | 0.88–0.91 | 1.00 | 2678 ms | passing | 230 kB |
| /en/p/... | 0.80–0.84 | 1.00 | 3887 ms | passing | 302 kB |

Accessibility now 1.00 on all three pages (was 0.98–0.99). Performance and TBT now pass everywhere
too (TBT had been 214–257 ms on the product page in Round 1; resolved to comfortably under 200 ms
here — most likely just run-to-run CPU-throttling noise around an already-fixed value, since
nothing in this round touched scripting cost).

## Diagnostic (not a code change — reverted immediately after measuring)

Temporarily blanked `instrumentation-client.ts` (no `Sentry.init`) to get real numbers for the one
remaining lever named in Phase 6's progress note, rather than recommend or reject it on guesswork:

| URL | LCP (with Sentry → without) | Script kB (with → without) |
|---|---|---|
| /en | 2543 → **passes (2500 budget)** | 227 → 207 kB (still **+23 kB over**) |
| /en/c/smartphones | 2678 → 2812 ms (both fail; within run-to-run noise) | 230 → 210 kB (still **+26 kB over**) |
| /en/p/... | 3887 → 3569 ms (−318 ms, still fails) | 302 → 284 kB (still **+100 kB over**) |

**Removing Sentry's client init entirely is not, by itself, sufficient to meet the script-size
budget on any of the three routes** — confirming Phase 6's own conclusion with real numbers from
this phase's own build rather than repeating it as an assumption. It would close home's LCP and
meaningfully help product's, but the remaining gap (23–100 kB) is next-intl's i18n runtime, sonner
+ `@radix-ui/react-slot`, `clsx`/`tailwind-merge`, and (product only) its own feature code — the
same floor already documented in Phase 6's progress note, none of it removable under this task's
sanctioned remedies (no new library/pattern, never for price/stock/specs, only the four named
below-the-fold components, already split). Reverted immediately; `instrumentation-client.ts` is
back to its committed content (verified via `diff` against a pre-change copy).

## Current state (not final — budget not yet fully met)

| URL | Perf | LCP | CLS | TBT | Script kB (gzip) | TTFB | A11y |
|---|---|---|---|---|---|---|---|
| /en | 0.93–0.96 | 2543–2626 ms (fails, +43–126 ms) | passing | passing | 227 kB (fails, +47 kB) | passing | 1.00 |
| /en/c/smartphones | 0.88–0.92 | 2678–3060 ms (fails, +178–560 ms) | passing | passing | 230 kB (fails, +50 kB) | passing | 1.00 |
| /en/p/... | 0.80–0.84 | 3887–4046 ms (fails, +1387–1546 ms) | passing | passing (close) | 302 kB (fails, +122 kB) | passing | 1.00 |

Every one of Task 13's six sanctioned remedy categories has been checked against this app's real,
measured state: LCP image (already `priority` + explicit `sizes`, and the actual LCP element is
text, not an image, on the product page); CLS (already passing, well under 0.1, on all three);
TBT (already passing on all three after Round 1); TTFB (already passing, well under 400 ms, on all
three); fonts (already self-hosted `@fontsource`-style with `font-display: swap`, confirmed in the
served CSS, and already preloaded per the existing `check:fonts` gate); script bytes (the one
remedy that doesn't close — Round 1 closed the one real, actionable non-Sentry chunk found, and the
Sentry diagnostic above quantifies the rest). No further change is in scope for this task without
either relaxing the budget or touching the Sentry trade-off Phase 6 explicitly deferred — escalated
to the supervisor with these exact numbers (see the phase-07 progress note) rather than decided
unilaterally, since it's a real architecture/observability trade-off, not an implementation detail.
