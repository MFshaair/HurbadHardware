# Lighthouse measure-fix log (Phase 7 Task 13)

Budget (01-product-spec.md §6): Performance ≥ 85 mobile · LCP ≤ 2500 ms · CLS ≤ 0.1 ·
TBT ≤ 200 ms (INP lab proxy) · script bytes ≤ 184320 (180 kB) · TTFB ≤ 400 ms.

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
`--collect.url=<preview>/...`. Fixed in the same commit as this log (not a separate Task 12 commit,
since the bug was only discoverable by actually running `pnpm lhci`, which Task 12's own scope
explicitly deferred to this task).

## Round 0 — baseline

| URL | Perf | LCP | CLS | TBT | Script kB | TTFB |
|---|---|---|---|---|---|---|
| /en | 0.85 | 4002.8 ms | 0.000 | 185.5 ms | 321.8 | 46.6 ms |
| /en/c/smartphones | 0.83 | 4231.7 ms | 0.000 | 186.0 ms | 320.0 | 29.5 ms |
| /en/p/samsung-galaxy-s25-256gb | 0.76 | 4492.0 ms | 0.039 | 333.0 ms | 423.1 | 37.5 ms |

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

## Round 1 — parallelize the product page's two extra serial awaits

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

## Round 2 — convert `QuestionsTab` to a server component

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
its own tiny chunk, not the page's real weight — see the bundle finding below).  **Reverted** —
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

## Why the two remaining failures were not chased further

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
reference that chunk), so it was not indicting these three pages at all.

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

## Addendum — after merging Worker A's concurrent Phase 6 bundle-budget rework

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
outside this task's scope — not claimed here, and no further trimming attempted on top of it:
Worker A's bundle rework is their own active Phase 6 area, and duplicating or second-guessing it
from this task would risk exactly the kind of speculative, uncoordinated change Task 13's own rule
warns against. `pnpm check:bundle` still exits 1 (all three routes remain over budget, if narrowly
for home/category), so the conclusion in Final below is unchanged: budget not met, nothing further
attempted here.

## Final

Budget **not met** in this environment after applying and properly re-measuring every sanctioned
remedy whose precondition held (4 and, informally, the same "don't serialize independent work"
principle behind 5); the other four remedies' preconditions were checked and do not apply to any of
the three URLs (no LCP image on any page; CLS, TTFB and fonts already pass everywhere). Both
attempted changes were reverted per "if a change does not improve the indicted metric, revert it" —
the working tree after this task is byte-for-byte identical to before it for every source file
except this log, `.lighthouserc.json` and `tests/unit/lighthouse-config.test.ts` (the two genuine
Lighthouse-config bugs fixed above, needed before any measurement could run at all). `pnpm lhci`
output (the clean Round 0 / final re-run) is pasted into `docs/plans/progress/phase-07.md`'s own
Task 13 section, including the two real, already-existing pre-commit findings worth carrying
forward: `pnpm check:bundle` (wired into CI's `e2e` job via `check:perf`) is failing on `main` right
now for the same structural reason documented above, independent of anything in this task; and the
home page's hero-carousel CTA and slide-nav controls fail Lighthouse's `target-size` accessibility
audit (confirmed real, reproducible, unrelated to performance) — both flagged for a follow-up task,
not fixed here, since neither is in Task 13's sanctioned remedy list.
