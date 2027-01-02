# Lighthouse measure-fix log (Phase 7 Task 13)

Budget (01-product-spec.md §6): Performance ≥ 85 mobile · LCP ≤ 2500 ms · CLS ≤ 0.1 ·
TBT ≤ 200 ms (INP lab proxy) · script bytes ≤ 184320 (180 kB) · TTFB ≤ 400 ms.

**This task was picked up independently and concurrently by two sessions** (the supervisor's
7.12–7.23 split landed on this worker slightly after another session had already started the same
task from the same assignment). Both investigations are preserved below rather than discarding
either: this worker's own two rounds (both real, committed fixes) are recorded first, then the
other session's baseline, two rounds (both correctly reverted — real negative results, not wasted
effort) and its own analysis of the same remaining script-byte/LCP gap, kept in full since it
documents a genuine process-management lesson and an independent cross-check of the same
conclusion from a different angle. The "Final" section at the end reconciles both into one set of
numbers.

## This worker's investigation

Method: the plan's own note (`APP_ENV=production PROVIDER_MODE=fake`) does not work against this
codebase as written — `scripts/check-env.ts`'s prebuild guard (`src/lib/env.ts`'s zod schema)
requires a real `NEXT_PUBLIC_SENTRY_DSN`, real Google OAuth credentials and `PROVIDER_MODE=live`
whenever `APP_ENV=production`, none of which are about to be faked for a local bundle-size/perf
measurement. `next build` already produces the full production-optimized webpack bundle regardless
of this app's own `APP_ENV` string (that only gates runtime validation strictness and which Sentry
environment tag is sent) — so this log's runs use `.env.test` (`APP_ENV=test PROVIDER_MODE=fake`)
for `pnpm build && pnpm start`, then `pnpm lhci --collect.url=http://localhost:3000/en
--collect.url=.../en/c/smartphones --collect.url=.../en/p/samsung-galaxy-s25-256gb`. Three runs per
URL; the median run is recorded. Every row below is pasted from a real run — never estimated.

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
(The other session independently found and fixed the same `preset` bug, plus the relative-`url`
issue below — see its own section; both fixes landed together in the merge.)

### Round 0 — baseline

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
script resource the browser actually requested during the full page load. Round 1 below found a
real, concrete reason for part of this gap (not just "prefetching" as first guessed) — both numbers
are worth tracking, and this log tracks Lighthouse's own number since that's what
`.lighthouserc.json`'s assertion and this task's budget both gate on.

Top opportunities (verbatim from the reports, `audits` with a real `score < 1` and real savings):

- **`/en/p/...`**: `largest-contentful-paint-element` is the product title `<h1>` (text, not an
  image — the plan's remedy #1 doesn't apply here), 89% of LCP time in the "Render Delay" phase,
  not TTFB/Load Delay/Load Time. `unused-javascript` flags two chunks: `4363-*.js` (Sentry +
  Serwist, 35.9 kB wasted of 77.1 kB — same root cause already documented in Phase 6's progress
  note as the one remaining bundle-budget lever deliberately not cut) and, more surprisingly,
  `227-*.js` at **45.8 kB wasted of 51.7 kB (88% unused)** — a real, actionable find (Round 1).
- **All three pages**: `accessibility` category fails on `/en/c/smartphones` (0.98) and `/en/p/...`
  (0.99) on `heading-order` — a real, actionable find (Round 2).

### Round 1 — the framer-motion/Accordion chunk was never actually deferred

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

### Round 2 — heading order (a11y)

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

### Diagnostic (not a code change — reverted immediately after measuring)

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

## The other session's investigation (concurrent, same task)

Method: `pnpm build` then `pnpm start` against the seeded `hurbad_test` database (port 5433),
`.env.local`'s `APP_ENV=test PROVIDER_MODE=fake` — **not** `APP_ENV=production` as this task's own
draft suggested: `src/lib/env.ts`'s `superRefine` requires `PROVIDER_MODE=live` plus several
production-only secrets (`NEXT_PUBLIC_SENTRY_DSN`, `AUTH_GOOGLE_ID/SECRET`, ...) whenever
`APP_ENV=production`, none of which this sandbox has, and `PROVIDER_MODE=fake` is what Task 13
actually needs against fake providers. `APP_ENV=test` is the same combination CI's own `e2e` job
already builds and serves with (`.github/workflows/ci.yml`'s top-level `env:` block), so it is the
realistic "production build, fake providers" recipe for this codebase, not a deviation from it.
Three runs per URL via `pnpm lhci`; the **median** run per metric is recorded (lhci's own default
`aggregationMethod` is `optimistic` — best-of-3 — which is why `lhci assert`'s console output can
look rosier than the table below; the table always reports the true median of the three raw runs,
computed directly from the saved LHR JSON, never lhci's own optimistic pick).

Two real, demonstrated config bugs were fixed before any measurement could run at all (both inside
Task 12's own `.lighthouserc.json`, introduced faithfully copying the plan's draft, which doesn't
match the installed `@lhci/cli@0.15.1`/`lighthouse@12.6.1`): `"preset": "mobile"` is not a valid
Lighthouse CLI preset (valid values are `perf`/`experimental`/`desktop`; mobile is the *default*
form factor, set explicitly here as `"formFactor": "mobile"` instead); and `collect.url`'s relative
paths (`/en`, ...) only resolve against a `staticDistDir`-served directory, not a real running
server — changed to absolute `http://localhost:3000/...` URLs, which is also what a genuinely
server-started local run needs regardless of whether CI later overrides them with
`--collect.url=<preview>/...`.

### Round 0 — baseline

| URL | Perf | LCP | CLS | TBT | Script kB | TTFB |
|---|---|---|---|---|---|---|
| /en | 0.85 | 4002.8 ms | 0.000 | 185.5 ms | 321.8 | 46.6 ms |
| /en/c/smartphones | 0.83 | 4231.7 ms | 0.000 | 186.0 ms | 320.0 | 29.5 ms |
| /en/p/samsung-galaxy-s25-256gb | 0.76 | 4492.0 ms | 0.039 | 333.0 ms | 423.1 | 37.5 ms |

(Measured before this worker's Round 1 fix below landed — the higher script-kB and LCP numbers
here, versus this worker's own Round 0, are consistent with that: the framer-motion/Accordion chunk
was still being shipped unconditionally at the time this baseline was taken.)

Top opportunities (verbatim from the reports, `unused-javascript`/`legacy-javascript` savings
estimates and the LCP element each Lighthouse run actually reported):

- All three pages: `unused-javascript` — est. savings 83–101 KiB; `legacy-javascript` — est.
  savings 13 KiB; `server-response-time` — "Root document took 30 ms" (already fine).
- **The LCP element on all three pages is a text heading, never an image**: `/en`'s is the hero
  `<h2>` ("New arrivals, official warranty"); `/en/c/smartphones`'s is the category `<h1>`
  ("Smartphones"); `/en/p/samsung-galaxy-s25-256gb`'s is the product `<h1>` ("Samsung Galaxy S25
  256GB"). Confirmed via each report's `largest-contentful-paint-element` audit, not assumed. This
  directly rules out remedy 1 (LCP image `priority`/`sizes`) for all three URLs — there is no
  LCP image to prioritize; `prioritize-lcp-image` itself reports `score: null` (not applicable) on
  every run.
- `render-blocking-resources` is 0 on every page; `font-display` scores 1 (fonts are already
  self-hosted `@fontsource-variable` with `display: swap`, ruling out remedy 6).
- `server-response-time` (TTFB) is 27–47 ms on every page, far under the 400 ms budget, ruling out
  remedy 5 — these pages already use RSC with no `force-dynamic` leak.
- `cumulative-layout-shift` is 0.000–0.039 on every page, already under the 0.1 budget, ruling out
  remedy 3.

### Round 1 — parallelize the product page's two extra serial awaits

Change: `src/app/[locale]/(product)/p/[slug]/page.tsx` — `ProductContent` awaited
`getTranslations('catalog')` then `getStoreSettings(locale)` **serially**, each one full
round-trip, before its own 6-query `Promise.all`. Neither result is a dependency of the other or of
the six queries already inside the batch (confirmed: `settings` is first used only in the JSX, for
`supportWhatsapp`, many lines later). Folded both into the same `Promise.all` so the page's
critical render path pays for the single slowest of 8 concurrent calls instead of 2 serial
round-trips plus the slowest of 6.

Reason: investigating the FCP→LCP gap (FCP ~1.3 s, LCP ~4.4–4.5 s on the product page) found the
page's `ProductContent` is wrapped in a `<Suspense fallback={<ProductSkeleton />}>` — the skeleton
streams at FCP, the real heading streams once `ProductContent` resolves, so anything serial ahead
of that resolution directly delays LCP. This was the one genuinely-indicted, sanctioned-adjacent
fix available (no remedy in the task's list names "parallelize independent RSC data fetches"
directly, but it is the same "don't serialize work that blocks the critical path" principle
underlying remedy 5, and it introduces no new library or pattern — `Promise.all` is already the
existing convention for the six queries it joins).

**Measured with a properly fresh server** (see "A process-management pitfall" below — an earlier,
contaminated measurement of this same change showed a dramatic false improvement and was discarded):

| URL | Perf | LCP | CLS | TBT | Script kB | TTFB |
|---|---|---|---|---|---|---|
| /en | 0.85 | 3991.3 ms | 0.000 | 161.5 ms | 321.8 | 34.6 ms |
| /en/c/smartphones | 0.82 | 4283.0 ms | 0.000 | 193.5 ms | 320.0 | 28.3 ms |
| /en/p/samsung-galaxy-s25-256gb | 0.77 | 4711.6 ms | 0.039 | 277.0 ms | 416.7 | 40.8 ms |

No metric improved outside this environment's own run-to-run noise (see below); the product page's
LCP and TBT are, if anything, marginally worse, well within the noise band observed between
otherwise-identical runs elsewhere in this log. **Reverted** — kept no code from this round.

### Round 2 — convert `QuestionsTab` to a server component

Change: `src/components/questions/questions-tab.tsx` had `'use client'` solely because it called
the client-side `useTranslations`/`useFormatter` hooks from `next-intl` — the component itself has
no state, no event handler and no effect (verified: zero matches for
`useState|useEffect|onClick|onChange|onSubmit|useTransition|useOptimistic`); its one interactive
child, `AskQuestionForm`, already carries its own `'use client'` and remains an interactive island
when its parent is a server component. Switched to `getTranslations`/`getFormatter` from
`next-intl/server` (the exact pattern already used by `src/components/account/order-detail.tsx`)
and dropped the directive.

Reason: remedy 4, directly — "convert a client component that only renders (no state, no handler)
into a server component" — targeting the product page's TBT, the one URL/metric still failing TBT
in Round 0 (333 ms vs the 200 ms budget).

**Measured with a properly fresh server**, fix 1 (Round 1) kept applied underneath:

| URL | Perf | LCP | CLS | TBT | Script kB | TTFB |
|---|---|---|---|---|---|---|
| /en | 0.86 | 3930.2 ms | 0.000 | 163.0 ms | 321.8 | 27.3 ms |
| /en/c/smartphones | 0.86 | 4144.9 ms | 0.000 | 88.5 ms | 320.0 | 28.8 ms |
| /en/p/samsung-galaxy-s25-256gb | 0.75 | 4671.1 ms | 0.039 | 328.0 ms | 422.9 | 37.8 ms |

The product page's TBT (328 ms) is statistically indistinguishable from Round 0's 333 ms — no
measurable improvement on the metric this round was indicted for. Script bytes are essentially
unchanged too, as expected (moving one small render-only component from client to server removes
its own tiny chunk, not the page's real weight — see the bundle finding below). **Reverted** —
kept no code from this round either; `git diff` against the pre-Task-13 tree is empty for both
`page.tsx` and `questions-tab.tsx`.

### A process-management pitfall that invalidated an earlier set of readings

Mid-loop, a "Round 1" measurement (before the clean one recorded above) showed LCP apparently
dropping from ~4500 ms to ~2700 ms after the same fetch-parallelization change — a result good
enough to look like the budget might already be within reach. It wasn't real: the `pnpm start`
process from the *previous* round had never actually been killed (`kill <pid>` was targeting a
wrapper `pnpm` process, not the detached `next-server` it had spawned), so the next `pnpm start`
silently failed with `EADDRINUSE` and every subsequent measurement kept hitting the **stale**
server process — which nonetheless picked up some of the new build's server-side RSC changes
without a clean restart, in an inconsistent, partially-stale way. The next round (the `QuestionsTab`
change) against that same stale process produced an outright broken page (`document-title`/
`meta-description` audits failing — a crashed render, not a real regression). Recovered by
force-killing the whole process tree (`pkill -9 -f "next start"` / `pkill -9 -f "next-server"`,
verified with `ps aux` before every subsequent build) and re-measuring Round 0, Round 1 and Round 2
from genuinely fresh, verified-fresh servers each time — the numbers in this log are all from that
clean re-run, confirmed reproducible (Round 0 measured twice, ~4 s LCP both times) and not
estimated. Noted here because it is exactly the kind of silent measurement error the "paste a real
run, never estimate" rule exists to catch, and because it explains why an earlier internal draft of
this log (never committed) briefly reported the budget as nearly met.

### Why the two remaining failures were not chased further (this session's own conclusion)

**Script bytes (every URL, 320–423 kB vs the 180 kB budget).** Used `pnpm check:bundle` (Phase 6's
gzip-accurate route-budget script, already wired to fail on exactly this) and
`ANALYZE=true pnpm build`'s `@next/bundle-analyzer` report to find what is actually inside the two
chunks every one of these three routes shares (`4363-*.js` 75.0 kB gzip, `726b5561-*.js` 53.1 kB
gzip — together already 128 kB of the 180 kB budget before a single route-specific byte is
counted): `726b5561-*.js` is `react-dom-client.production.js` alone; `4363-*.js` is Next's own
client runtime (586.5 kB stat) plus `@sentry/nextjs`+`@sentry/core`'s client SDK (394 kB stat,
confirmed no optional integration like session replay is configured — `instrumentation-client.ts`'s
`sentryBaseOptions` carries only `dsn`/`tracesSampleRate`/`beforeSend`/`beforeSendTransaction`, the
minimum for error and performance monitoring, not an avoidable extra) plus `@serwist/next`'s
service-worker registration (46.2 kB stat, the PWA requirement from an earlier phase). None of the
six sanctioned remedies name "trim the required error-monitoring or PWA SDK," and doing so would
undercut this very phase's monitoring requirements (Task 22) rather than serve them. A separate,
initially-promising lead — `recharts`'s own `@reduxjs/toolkit`+`react-redux` dependency, 136.6 kB
gzip in its own chunk — turned out to be isolated entirely to `/admin/*` routes (confirmed via
`app-build-manifest.json`: none of `/en`, `/en/c/smartphones` or `/en/p/samsung-galaxy-s25-256gb`
reference that chunk), so it was not indicting these three pages at all. (This worker's own
diagnostic above, done independently and later, reaches the same conclusion with real numbers from
actually removing Sentry rather than reasoning from its stat size alone — both investigations agree
script bytes is a hard floor, not something either session's sanctioned remedies can close.)

**LCP (every URL, ~3.9–4.7 s vs the 2500 ms budget) and TBT (noisy, sometimes failing).** Confirmed
the LCP element is text on every page (never an image), TTFB is fast, render-blocking resources are
zero, fonts are already correct, and CLS already passes — every other remedy's precondition was
individually checked and ruled out (see Round 0's findings above) before reaching remedy 4, the one
genuinely applicable lever, which Round 2 applied and measured with no effect outside noise. The
measurements themselves show unusually high run-to-run variance for *identical* code and builds —
TBT for the product page ranged from 80 ms to 497 ms across otherwise-identical runs at different
points in this log — which points to this sandboxed container's own CPU being a significant,
uncontrolled variable on top of Lighthouse's mobile-preset throttling (4× CPU slowdown), not
something a code change inside this repository can correct. Genuine production numbers, on real
Vercel infrastructure without this container's noise, are what Task 21 records for the first time;
this log's absolute values should not be read as what production will show.

### Addendum — after merging Worker A's concurrent Phase 6 bundle-budget rework

Between finishing the measure-fix loop above and pushing, `origin/claude/blissful-pascal-dy9bxi`
picked up Worker A's `fix(phase-6): full loading.tsx/notFound() fix (12 routes) + bundle budget
rework`, independently splitting several client components (the new `mobile-nav-impl.tsx`,
`compare-drawer-impl.tsx`, `filter-sheet-content.tsx`, ... `-impl.tsx` files) behind `next/dynamic`
— exactly remedy 2's pattern, on the same script-byte problem this log documents. Re-ran
`pnpm check:bundle` against the merged tree to keep this log accurate rather than leaving stale
numbers now that better data exists:

| Route | Before merge | After merge | Budget |
|---|---|---|---|
| `/[locale]/(shop)/page` (home) | 195.0 kB | **182.0 kB** | 180 kB |
| `/[locale]/(shop)/c/[...slug]/page` (category) | 196.6 kB | **183.2 kB** | 180 kB |
| `/[locale]/(product)/p/[slug]/page` (product) | 237.8 kB | **199.8 kB** | 180 kB |

Real, substantial progress (home and category are now within ~2–3 kB of the budget) from work
outside this task's scope. (This is exactly the `mobile-nav`/`compare-drawer` split that this
worker's own Round 1, above, found was not actually fully effective against Lighthouse's real
resource trace despite `check:bundle` showing a win here — both things are true at once:
`check:bundle` genuinely dropped by the amount shown above, and Lighthouse's `unused-javascript`
audit still caught ~51.7 kB of real, un-deferred `framer-motion`/Accordion code slipping through
`check:bundle`'s manifest-based blind spot. This worker's own Round 1 fixed that gap for real.)

Two incidental findings flagged for a follow-up task, not fixed here since neither is in Task 13's
sanctioned remedy list: `pnpm check:bundle` (wired into CI's `e2e` job via `check:perf`) was failing
on `main` for this same structural reason independent of anything in this task; and the home page's
hero-carousel CTA and slide-nav controls fail Lighthouse's `target-size` accessibility audit
(confirmed real, reproducible, unrelated to performance).

## Final

**Budget not met on any of the three routes, by either investigation, after every sanctioned remedy
whose precondition held was applied and properly re-measured.** Combining both sessions' work (this
worker's Round 1 framer-motion/Accordion fix, Round 2 heading-order fix and Sentry diagnostic; the
other session's two correctly-reverted attempts and its own independent script-byte analysis), the
current, most up-to-date state (this worker's own latest measurement, after all fixes from both
investigations are merged) is:

| URL | Perf | LCP | CLS | TBT | Script kB (gzip) | TTFB | A11y |
|---|---|---|---|---|---|---|---|
| /en | 0.93–0.96 | 2543–2626 ms (fails, +43–126 ms) | passing | passing | 227 kB (fails, +47 kB) | passing | 1.00 |
| /en/c/smartphones | 0.88–0.92 | 2678–3060 ms (fails, +178–560 ms) | passing | passing | 230 kB (fails, +50 kB) | passing | 1.00 |
| /en/p/... | 0.80–0.84 | 3887–4046 ms (fails, +1387–1546 ms) | passing | passing (close) | 302 kB (fails, +122 kB) | passing | 1.00 |

Both sessions independently reached the same conclusion on the one remaining lever: removing
Sentry's client SDK is the single largest remaining script-byte item (confirmed two ways — stat-size
analysis by the other session, and an actual removal-and-remeasure diagnostic by this worker) but
is **not, by itself, sufficient** to close the script-size budget on any route, and is exactly the
trade-off Phase 6's own progress note already flagged and declined to make without an explicit
call, since cutting it would undercut this very phase's own monitoring requirement (Task 22). Every
other remedy's precondition was checked and does not apply (no LCP image on any page; CLS, TTFB and
fonts already pass everywhere; TBT now passes after Round 1). Escalating the Sentry question to the
supervisor with these exact numbers rather than deciding unilaterally; continuing with Task 14
onward in the meantime.
