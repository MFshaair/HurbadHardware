# Phase 2 — Cart, pricing, coupons, currency, wishlist — completion note

**Completed:** 2026-12-27
**Commits:** `7a5b1e4`..`b4fda85` (28 commits; this branch is shared with the concurrent Phase 3
worker, so Phase 3 `feat(orders|payments|notifications|loyalty)` commits are interleaved in this
range — they are not Phase 2 work and are not covered by this note).

This note covers Tasks 14–19 (the author of this note); Tasks 1–13 were already committed before
this worker started and are covered by the commit messages above (pricing, currency rates,
inventory, coupons, cart service/DTO/actions, cart store/badge, `AddToCartButton`/`PurchaseActions`,
`CartLine`/`CouponForm`/`CartSummary`, cart page).

## Gate output

### pnpm typecheck

```
> hurbadhardware@0.1.0 typecheck /home/user/HurbadHardware
> tsc --noEmit
```
(no output — 0 errors)

### pnpm lint

```
> hurbadhardware@0.1.0 lint /home/user/HurbadHardware
> eslint .
```
(no output — 0 errors)

### pnpm i18n:check

```
> hurbadhardware@0.1.0 i18n:check /home/user/HurbadHardware
> tsx scripts/i18n-check.ts

i18n:check ok — 370 keys in both locales
```

### pnpm test:unit --coverage

```
 Test Files  70 passed (70)
      Tests  406 passed (406)
   Start at  07:49:16
   Duration  15.34s (transform 1.85s, setup 7.86s, collect 7.96s, tests 4.70s, environment 7.67s, prepare 5.22s)

 % Coverage report from v8 (relevant Phase 2 scopes; unit project only)
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-------------------|---------|----------|---------|---------|-------------------
 src/features/cart |   25.26 |      100 |    5.71 |   25.26 |   (DB-dependent; see note below)
 ...atures/coupons |   53.42 |      100 |      20 |   53.42 |   (DB-dependent; see note below)
 ...tures/currency |      35 |      100 |   33.33 |      35 |   (DB-dependent; see note below)
 ...ures/inventory |    8.51 |      100 |       0 |    8.51 |   (DB-dependent; see note below)
 ...atures/pricing |   98.85 |    96.66 |     100 |   98.85 |
  ...tive-price.ts |   95.55 |    96.87 |     100 |   95.55 | 42-43
  engine.ts        |     100 |    96.49 |     100 |     100 | 59,65
 ...s/stock-alerts |       0 |       50 |      50 |       0 |   (DB-dependent; see note below)
 ...tures/wishlist |       0 |       20 |      20 |       0 |   (DB-dependent; see note below)
 ...tures/users    |   23.61 |    57.14 |      25 |   23.61 |   (DB-dependent; see note below)
-------------------|---------|----------|---------|---------|-------------------
```

**Note on coverage measurement:** `12-testing.md §5`'s floors are enforced by `vitest.config.ts`'s
`coverage.thresholds` (opt-in via `ENFORCE_COVERAGE=true`) across **both** the `unit` and
`integration` projects combined — most Phase 2 feature modules (`cart`, `coupons/service.ts`,
`currency/service.ts`, `inventory/service.ts`, `stock-alerts`, `wishlist`, `users/preferences`) are
thin wrappers over `db` calls by design and are exercised by the integration suite, not the unit
suite. Task 19 Step 2's suggested `pnpm test:unit --coverage --coverage.include=...` command
therefore under-reports `coupons` (53.42% — `rules.ts` is unit-tested at 100%, `service.ts` is
integration-tested). See "Coverage floors" below for the correct combined measurement, which is
what CI actually enforces.

### pnpm test:int

```
 Test Files  31 passed (31)
      Tests  197 passed (197)
   Start at  07:55:00
   Duration  25.18s
```

Includes, among Phase 2's own suites: `cart/coupon-merge` (16), `cart/service` (16), `cart/dto`
(11), `cart/actions` (9), `coupons/limits` (8), `stock-alerts/subscribe` (8), `wishlist/toggle` (5),
`wishlist/queries` (2), `users/preferences` (4), `currency/rates` (3), `currency/refresh-rates` (2),
`inventory/available` (4), `seed` (7) — all passing, plus Phase 0/1/3 suites sharing this branch.

### pnpm build

```
   ▲ Next.js 15.5.28
 ✓ Compiled successfully in 20.9s
 ✓ Generating static pages (22/22)

Route (app)                                 Size  First Load JS
┌ ƒ /__fake/messages                         0 B            0 B
├ ƒ /__fake/upload/[...key]                  0 B            0 B
├ ○ /_not-found                          1.15 kB         182 kB
├ ● /[locale]                            5.83 kB         242 kB
├ ƒ /[locale]/[...rest]                    333 B         181 kB
├ ● /[locale]/account/wishlist           2.84 kB         239 kB
├ ƒ /[locale]/b/[slug]                     314 B         243 kB
├ ƒ /[locale]/c/[...slug]                  314 B         243 kB
├ ● /[locale]/cart                       7.04 kB         230 kB
├ ● /[locale]/compare                    5.21 kB         241 kB
├ ƒ /[locale]/p/[slug]                   11.2 kB         254 kB
├ ● /[locale]/search                       314 B         243 kB
├ ● /[locale]/sign-in                    1.93 kB         280 kB
├ ● /[locale]/sign-in/check-email        4.67 kB         210 kB
├ ● /[locale]/sign-in/recover              900 B         279 kB
├ ƒ /api/auth/[...nextauth]                334 B         181 kB
├ ƒ /api/health                            333 B         181 kB
├ ƒ /api/search/suggest                    334 B         181 kB
├ ○ /robots.txt                            334 B         181 kB
└ ○ /sitemap.xml                           333 B         181 kB

ƒ Middleware                              108 kB
```

`/en/account/wishlist` and `/so/account/wishlist` (Task 16) build as prerendered SSG routes.
`/en/cart` and `/so/cart` (Tasks 9–14, 18) are dynamic (`force-dynamic`, as required for
cookie-driven currency/locale).

### pnpm test:e2e

```
  41 passed (39.0s)
  3 failed:
    [desktop] catalog.spec.ts:23:7 › category page lists products, filters by brand and paginates by URL
    [desktop] catalog.spec.ts:52:7 › sorting is URL-driven and shareable
    [mobile]  catalog.spec.ts:23:7 › category page lists products, filters by brand and paginates by URL
```

The 3 failures are a **pre-existing Phase 1 defect**, not Phase 2 scope and not caused by this
phase's changes: `docs/plans/progress/phase-01.md` Task 26 already documents that
`useListingUrl`'s `router.replace()` never committed a search-params-only navigation on the
category route, switched to `router.push()` as a fix, and explicitly records the residual risk as
"mitigated but not eliminated" with a non-zero flake rate under CI retries. Reproduced here outside
Playwright too (a bare Node script driving the same Chromium binary saw the URL never change after
the click), confirming it is the same known defect, not new breakage. This worker did not modify
`catalog.spec.ts` or the listing/filter feature code — out of Phase 2's scope.

Tasks 18's own specs (`cart.spec.ts`, `currency.spec.ts`) and the pre-existing `smoke.spec.ts`
passed in full, across both the `desktop` and `mobile` projects, on every run (repeated multiple
times for confidence, including the final gate run above).

**Environment note:** this sandbox's pre-installed Chromium (`/opt/pw-browsers/chromium-1243`)
predates the `chromium_headless_shell-1248` revision the project's pinned `@playwright/test`
expects by default. `playwright.config.ts` now reads an optional `PLAYWRIGHT_CHROMIUM_PATH` env var
(unset by default, so CI and other environments are unaffected) to override
`launchOptions.executablePath` for sandboxes with this mismatch; this run used
`PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium`.

## Coverage floors

| Scope | Required | Measured (combined unit+integration, matching `ENFORCE_COVERAGE=true`) |
|---|---|---|
| src/features/pricing | 90% | 98.85% |
| src/features/coupons | 90% | 99.31% |
| src/features/inventory | 90% | 100% |

Measured via `ENFORCE_COVERAGE=true pnpm exec vitest run --coverage` (both projects in one
invocation, so coverage merges correctly). That same run surfaces `src/features/payments` (55.53%)
and `src/features/loyalty` (60.6%) below their 90% floors, and the project-wide line floor (64.8%
vs 70%) — all three are Phase 3/4 work-in-progress on this shared branch (owned by the concurrent
Phase 3 worker, mid-flight at the time of this run), not Phase 2 deliverables, and are out of this
note's scope to fix.

## MVP items delivered (Tasks 14–19; Tasks 1–13 delivered K1–K5, C13, 4.4, M9 before this worker started)

| Id | Feature | Task(s) | Commit |
|---|---|---|---|
| M4 | Country/currency auto-detect with user override — switcher wiring + `User.currency` | 14 | `abf98ca` |
| A7 | Wishlist (signed-in only; guest prompted to sign in; never stored for guests) | 15 (service, action, button + prompt) | `8f928f9` |
| A7 | Wishlist — account page | 16 | `cd9f2f0` |
| C12 | Back-in-stock alerts — subscribe side (`subscribeStockAlert`, `StockAlertDialog`, dedupe; also finishes Task 11's deferred `PurchaseActions` wiring) | 17 | `74fb16d` |
| M4, M9 | E2E cart journey with coupon + currency switch; 2 real bugs found and fixed (see Spec deviations) | 18 | `b4fda85` |
| — | Phase gate and this progress note | 19 | (this commit) |

## Spec deviations

1. **`CartSummary`'s `<dl>` nested a `<Separator role="none">` directly inside it (Task 18, fixing
   Task 12/13 code).** axe's `only-dlitems` rule flagged this as a serious violation on the cart
   page (M9's "0 serious/critical" requirement). Fixed by splitting the summary into two sibling
   `<dl>` blocks (the itemised rows, then the total row) with the `Separator` between them as a
   sibling, not a child.
2. **`CartPageView`'s `useState(initialCart)` never adopted a fresh server re-render (Task 18,
   fixing Task 13 code).** Switching currency wrote the `hh_currency` cookie and called
   `router.refresh()` correctly, but `CartPageView` kept showing the old currency's totals until a
   hard reload, because `useState`'s initial value is only read on first mount — a parent
   re-render with a new `initialCart` prop (exactly what `router.refresh()` produces) was silently
   ignored. Fixed with a `useEffect(() => setCart(initialCart), [initialCart])` sync, covered by a
   new regression test in `tests/unit/components/cart/cart-page-view.test.tsx`.
3. **Plan code referenced `prisma`, `src/lib/turnstile.ts`'s `verifyTurnstile`, and a client-side
   `BotIdClient`/`turnstile-widget.tsx` token widget for Task 17.** Per RECONCILIATION A1/I6 and
   this worker's dispatch instructions, used `db` from `@/lib/db` and `verifyHuman(ctx)` from
   `@/lib/human` (invisible BotID, no token field, no widget) instead — matching the existing
   `requestOtpAction` pattern. No `turnstile-widget.tsx` was created.
4. **`src/features/currency/actions.ts`'s `setDisplayCurrency` became dead code once Task 14
   rewired `CurrencySwitcher` to call `setCartCurrency`** (per B9, which also writes `Cart.currency`
   and, now, `User.currency`). Removed it and its re-export, and rewrote its unit test to assert
   the new `setCartCurrency` call instead.
5. **`catalog.notifyMe`/`catalog.notifyMeSoon` message keys became unused** once Task 17 replaced
   the disabled "notify me" stub in `PurchaseActions` with the real `StockAlertDialog` (which has
   its own `stockAlert.notifyMe` key). Removed from both `messages/en.json` and `messages/so.json`.
6. **`PurchaseActionsProps` gained one field, `inWishlist: boolean`**, beyond RECONCILIATION B4's
   frozen Phase 1 contract (`productId`, `variantId`, `quantity`, `availability`, `productSlug`,
   `productName`, `variantLabel`, `categoryPath`, `supportWhatsapp?`, `productUrl?`). B4 says
   "Phase 2 replaces only the component body" to stop the component from being restructured around
   the plan's different (`variant: VariantDTO`-shaped) Task 11 end state; it does not anticipate
   Task 15 adding the wishlist feature. Threaded through from `ProductPage` → `ProductContent`
   (now also resolving `userId` and `isInWishlist`) → `ProductDetailView` → `PurchaseActions`.
7. **Factory/API shape corrections**, applied throughout Tasks 14–18 wherever the plan's example
   code didn't match the real codebase (adapted at each call site, not re-litigated): `createProduct`
   returns the bare `Product` (variants fetched separately via `db.productVariant.findMany`), not
   `{ product, variants }`; `getProductCards(ids, locale, currency, country)` takes 4 args;
   `resolveRequestContext()` (not a nonexistent `getCartViewContext`) is the real way to read
   locale/currency/country/userId outside an action; `WishlistItem`'s compound key resolves as
   `userId_productId` (Prisma's default naming for `@@id([userId, productId])`); the account route
   group (`src/app/[locale]/(account)/account/wishlist/`) did not exist yet and was created fresh;
   `tests/e2e/helpers/auth.ts` (`signInByOtp`) did not exist yet (though referenced by the Task 18
   plan as a "Phase 0 helper") and was written fresh against the real sign-in form's actual labels
   (`PhoneOtpForm`, `OtpInput`) and the real `/__fake/messages` route.
8. **E2E test hardening beyond the plan's literal assertions**, to make Task 18's specs reliable
   rather than flaky in this run: scoped `cart-total` lookups to the Order summary region
   (`getByRole('region', { name: 'Order summary' })`) to avoid a strict-mode violation from a
   transient duplicate node while the page settles after a mutation; generate a fresh random phone
   number per `signInByOtp` call (the plan's single hardcoded number hits Twilio-style per-phone
   OTP resend cooldowns on repeated local runs); target the footer's always-visible
   `CurrencySwitcher` directly instead of conditionally opening the mobile nav drawer.

## Handover to Phase 3

- `computeCartTotals(input: ComputeCartTotalsInput): CartTotals` — `src/features/pricing/engine.ts`
- `loadCartAggregate` (aliased `loadActiveCart`), `toPricingLines`, `toCouponLines`, `buildCartDTO` — `src/features/cart`
- `validateCoupon`, `reserveRedemption`, `releaseRedemption` — `src/features/coupons`
- `getAvailable`, `getAvailableForCountry`, `getAvailableMany`, `warehouseForCountry` — `src/features/inventory`
- `getRates`, `getRate`, `refreshRates` — `src/features/currency` (cron registration is Phase 4)
- `getWishlist`, `getWishlistProductIdSet`, `toggleWishlistItem` — `src/features/wishlist` (new this phase)
- `subscribeStockAlertService` — `src/features/stock-alerts` (new this phase; the notify job that
  marks `StockAlert.notifiedAt` is Phase 4, per the Coverage map)
- `setUserCurrency`, `setUserCountry`, `getUserPreferences` — `src/features/users/preferences`
  (new this phase)
