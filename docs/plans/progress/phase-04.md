# Phase 4 — Notifications, Jobs and Account — progress

Status: IN PROGRESS
Started: 2026-12-27

Working alongside a sibling worker on Phase 3 (checkout/payments/orders) on the same branch.
Per the supervisor's standing instruction, file-overlap risk with that worker is checked before
each task (`git fetch` + `git log --oneline`) and any edit to an order/payment/checkout-shaped
file is cleared with the supervisor first; everything else proceeds autonomously, with judgment
calls documented here rather than asked about in advance.

## Task 1 — Inngest client, typed events, serve route, fake step, `requestNotification` emit (HRN-105) — DONE

`src/lib/inngest/{client,events,emit,step-like}.ts`, `src/lib/inngest/functions/index.ts`,
`src/app/api/inngest/route.ts`, `tests/fakes/{fake-inngest,fake-inngest-step}.ts`,
`src/features/notifications/{templates,service}.ts` (minimal). Committed `6873b39`.

Deviations:
- `EVENT_NAMES` includes `order/cancelled` beyond the plan's list, because
  `src/features/orders/events.ts`'s existing `DomainEventName` union (Phase 3) already emits it
  and that signature must not change.
- `src/lib/inngest/client.ts` overrides `inngest.send` to a true no-op under
  `PROVIDER_MODE=fake` (records to `tests/fakes/fake-inngest.ts` instead), because the real SDK's
  `isDev: true` setting tries to reach a local Inngest Dev Server even in tests, which broke 18
  of the sibling's payment integration tests with `ECONNREFUSED` the moment `requestNotification`
  started emitting events for real.
- `requestNotification` keeps the Phase 3 `NotificationLog(QUEUED)` write (relied on by the
  sibling's `orders/transition` integration tests) in addition to the new `inngest.send`, not
  instead of it as the plan's literal code implied.
- `Events` type alias needs a targeted `eslint-disable` for `consistent-type-definitions`:
  Inngest's `EventSchemas().fromRecord<T>()` requires an index-signature-compatible type that
  `interface` doesn't provide structurally.
- `vi.mock` hoisting bug in the plan's own literal test code, fixed with `vi.hoisted()`
  (recurred in every later task's tests too — noted once here, not repeated below).

## Tasks 2+3 — Template registry, SMS copy, React Email layout and templates (HRN-106, HRN-107) — DONE

`src/features/notifications/{templates,sms-copy}.ts`, `emails/**`, `messages/{en,so}.json`
(`sms`, `email.subject` namespaces). Committed `9509644`.

Deviations:
- **`@react-email/components` and all its per-component sub-packages
  (`@react-email/body`, `button`, `container`, `head`, `heading`, `hr`, `html`, `link`,
  `preview`, `row`, `section`, `tailwind`, `text`) are deprecated on npm** ("Package no longer
  supported. Contact Support…") as of this install. `resend/react-email` consolidated every
  component into the `react-email` package itself (`react-email@6.11.23`'s `dist/index.mjs`
  re-exports `Body`, `Button`, `Container`, `Tailwind`, etc. plus `@react-email/render`).
  Verified via a web-fetch agent against the project's GitHub releases/README (no security
  advisory, looks like a planned consolidation, not a takedown) and by inspecting the published
  tarball directly. Installed `react-email` as a regular runtime dependency instead and import
  components from there; `@react-email/render` and `resend` were unaffected and installed as
  planned.
- `emails/components/layout.tsx` uses the real brand tokens from `src/app/globals.css`
  (`--color-primary #ff7417`, `--color-ink #0f0f10`, `--color-ink-2 #3d3d42`,
  `--color-hairline #e6e3db`, `--color-cream #fbfaf6`) instead of the plan's invented navy/amber
  palette (`#0B3D91`/`#F59E0B`). This app has one primary color and no separate "accent" token,
  so the CTA button reuses brand/on-primary (`#1a0c02`) for the same AA-contrast guarantee the
  site's own primary buttons rely on (RECONCILIATION H1 precedent: real design tokens win over a
  plan's invented colors).
- `TemplateDef.email.component` is typed `React.ComponentType<any>` with a targeted
  `eslint-disable`: the registry is necessarily heterogeneous (each template component has its
  own stricter `Props`), so `any` is the only type every component can satisfy there.
- Dropped the plan's `import 'server-only'` (not installed/used anywhere else in this codebase).
- All `type Props = {...}` / `type X = {...}` object-shaped aliases converted to `interface` per
  this repo's `consistent-type-definitions` rule.

## Task 4 — Twilio WhatsApp/SMS and Resend email channel adapters (HRN-108) — DONE

`src/features/notifications/channels/{whatsapp,sms,email,index}.ts`,
`src/lib/providers.ts` (`getMessageChannel` live branch). Committed `fa31181`.

Deviations:
- `getMessageChannel`'s live branch uses static imports of the channel classes, matching this
  file's existing style for other live providers (`OxrRateSource`, `R2Storage`), instead of the
  plan's lazy `require()`.
- `OutboundMessage` (`ports.ts`) gained an `attachments` field for the Resend invoice-attachment
  case; nothing else in the interface changed.
- `channels.test.ts`'s SMS assertion checks for `"mahadsanid"` (lowercase, mid-sentence) to match
  `messages/so.json`'s `sms.ORDER_CONFIRMED` copy as actually committed in Task 2, not the plan's
  assumed capitalised leading word.
- Lint fixes: `err.code` needs no cast once `'code' in err` narrows `err`; after the Resend SDK's
  `if (error) return …` branch, `data` is non-null per its own types, so `data.id` not `data?.id`.

## Task 5 — `dispatch()`, channel chain, `notify/dispatch` function (HRN-109) — DONE

`src/features/notifications/service.ts` (`dispatch`, `resolveRecipient`, `buildChannelChain`),
`src/lib/inngest/functions/notify-dispatch.ts`. Committed `964d86f`, merged with the sibling's
concurrent webhook-handler commits (clean auto-merge, re-verified full gate after), pushed
`4745b3c`.

Deviations:
- **Invoice-PDF attachment to the paid `ORDER_CONFIRMED` email (06 §2) is deferred.** The plan
  assumes Phase 3 Task 28 (`src/features/orders/invoice.tsx`, `renderInvoicePdf`) already exists;
  it does not — it is listed in the sibling's own `phase-03.md` progress note under "Remaining
  tasks". There is nothing to import yet, so `dispatch()` sends without an attachment and the one
  `dispatch.test.ts` case that exercised the invoice attachment was dropped. **Follow-up needed
  once Task 28 lands**: wire `renderInvoicePdf` back into `dispatch()`'s send call for a paid
  `ORDER_CONFIRMED` email.
- `tests/fixtures/factories.ts`'s `createOrder` gained additive optional overrides
  (`contactPhone`, `contactEmail`, `whatsappOptIn`, `paidAt`) for the guest-recipient test. The
  sibling concurrently added their own additive overrides (`currency`, `totalUsdCents`,
  `totalMinor`) to the same function for their webhook tests; both sets merged cleanly with no
  conflict, and the full gate (428 unit, 270 integration across 40 files) was re-run after the
  merge to confirm no regression in either worker's tests.
- `dispatch.test.ts` adapted to the real `tests/fakes/fake-channel.ts` API: `fakeMessages()` is a
  function (not an array), and the failure helper is `failNextSend`, not `failNext`.
- Dropped the plan's `input.locale ?? u.locale` / `?? o.locale` fallbacks:
  `notificationRequestedSchema` requires `locale`, so the right-hand side was always
  unreachable (ESLint `no-unnecessary-condition` agreed). `const locale = input.locale` directly.
- Replaced the plan's non-null assertions on `recipient.email!`/`recipient.phone!` (forbidden by
  this repo's lint config outside `tests/`) with an `addressFor()` helper, and an explicit
  `lastChannel === undefined` narrowing instead of `last!` after the channel-chain loop.
- `buildChannelChain`'s `SMS` case dropped the plan's `&& !(marketing && !recipient.smsOptIn)`
  clause, which is always true whenever the preceding `recipient.smsOptIn` already holds (dead
  condition the plan's own code carried).

## Task 6 — Twilio and Resend delivery webhooks with WhatsApp→SMS retry (HRN-110) — DONE

`src/features/notifications/webhooks.ts`, `src/app/api/webhooks/{twilio,resend}/route.ts`.
Committed `de01d60`, pushed.

Deviations:
- `svix@2.11.2`'s `Webhook.verify()` only checks the signature (throws on failure) and returns
  `undefined` — it no longer parses and hands back the request body like the version the plan was
  written against. Call it for its side effect, then `JSON.parse(raw)` separately.
- `env.TWILIO_AUTH_TOKEN` / `RESEND_WEBHOOK_SECRET` are `optionalStr` in `env.ts` (validated by
  their adapters at first use, not centrally), so both call sites coalesce to `''`.
- `status-webhooks.test.ts`'s `log()` helper typed with an explicit override shape instead of
  `Partial<Parameters<typeof db.notificationLog.create>[0]['data']>`: that type is a Prisma
  `CreateInput`/`UncheckedCreateInput` union, and `Partial`-spreading it loses the discriminant.

## Task 7 — `buildWhatsAppLink` for product/order questions (HRN-111) — DONE

`src/features/notifications/whatsapp-link.ts`. Committed `a03bda0`, pushed.

The floating "chat with support" WhatsApp button the plan's own Task 7 wanted to create
(`src/components/WhatsAppFab.tsx`, hidden on checkout) **already exists** from an earlier phase
at `src/components/layout/whatsapp-fab.tsx`, already mounted in `(shop)/layout.tsx`, already
hides itself on checkout via a pathname check. Did not touch it or build a duplicate. Only
`buildWhatsAppLink` (the locale-aware deep link with a pre-filled product/order question) was
genuinely new. No `chatOnWhatsApp` i18n key added since nothing consumes it yet.

## Task 8 — Loyalty earn, reversal, expiry, ledger summary (HRN-112) — DONE

`src/features/loyalty/{service,dto,index}.ts`. Committed `95c8df9`, pushed.

Deviations:
- **Real bug found and fixed in the plan's own formula**: `earnForOrder` is supposed to earn
  points only on the cash the customer actually paid, excluding any loyalty-funded part. The
  plan's formula was `totalUsdCents - loyaltyDiscountUsdCents`, but
  `src/features/pricing/engine.ts` computes `totalUsdCents` as `afterLoyalty + shipping` — i.e.
  already net of the loyalty discount in this codebase. Subtracting it again would double-count.
  Fixed to use `order.totalUsdCents` directly; confirmed against the plan's own test fixture
  numbers, which only check out with no second subtraction.
- `tests/fixtures/factories.ts`'s `createOrder` gained more additive optional overrides
  (`contactPhone`, `contactEmail`, `whatsappOptIn`, `paidAt`, `loyaltyDiscountUsdCents`,
  `loyaltyPointsRedeemed`) across this task and Task 5; the sibling concurrently added their own
  (`currency`, `totalUsdCents`, `totalMinor`) to the same function — both sets merged cleanly
  each time, full gate re-run after every merge.
- **Deferred, needs the supervisor's/sibling's sign-off**: wiring `reverseForOrder(order.id, tx)`
  into `src/features/orders/service.ts`'s `transition()` (replacing the inline loyalty-REDEEM-
  reversal code already there in the `CANCELLED` branch). That file is the sibling's active Phase
  3 scope; flagged it rather than editing it. `reverseForOrder` itself is built, tested, and
  exported from `@/features/loyalty`, ready whenever that edit lands.

## Task 9 — `orders/post-payment` and `orders/delivered` Inngest functions (HRN-113) — DONE

`src/lib/inngest/functions/{orders-post-payment,orders-delivered}.ts`. Committed `80e2d2d`, pushed.

Deviations:
- `commitReservations`'s real signature (Phase 3) is `(tx, order, actorId): Promise<void>`, not
  the plan's assumed `commitReservations(orderId): Promise<{committed: number}>`. Wrapped the
  call in `db.$transaction(...)` for the row lock it takes internally, passing `actorId: null`
  (system-initiated convergence, no staff actor).
- Reused the exact `ORDER_CONFIRMED:<orderId>` dedupeKey format `transition()` already uses for
  its synchronous notification, so a retry of this event naturally dedupes against it instead of
  double-sending — the intended "convergence" behaviour.
- Lint: two `if (a && a.b)` patterns rewritten as optional chains.

## Task 10 — Cron functions: reconcile, expire reservations, refresh rates, expire loyalty (HRN-114) — DONE

`src/lib/inngest/functions/{payments-reconcile,inventory-expire-reservations,
currency-refresh-rates,loyalty-expire}.ts`. Committed `f9eeecb`, pushed.

`inventoryExpireReservationsHandler`'s test asserts `{expired: 4}` rather than the plan's
assumed `{expired: 4, cancelledOrders: 1}`: the real `expireReservations()` (Phase 3,
`src/features/inventory/reservations.ts`) returns only `{expired: number}`.

## Task 11 — Cart abandonment sweep and hourly reminder job (HRN-115) — DONE

`src/features/cart/abandonment.ts`, `src/lib/inngest/functions/cart-abandonment.ts`. Committed
`b0c979c`, pushed.

- `createProduct()` returns a bare `Product` with no `.variants` relation included; the test
  fetches the created variant separately via `db.productVariant.findFirstOrThrow`, and passes
  `variants` as a `VariantSpec[]` (`{priceUsdCents, stock}`), not the plan's bare count.
- The plan's own test helper looped creating N `CartItem` rows at quantity 1 against the same
  single variant for an `items: N` cart — `CartItem` has `@@unique([cartId, variantId])`, so
  that always violates the unique constraint past the first row. Fixed to one row of quantity N,
  which produces the same aggregated `itemCount`. (Same `createProduct`-shape issue recurred in
  Task 12 below.)

## Task 12 — Back-in-stock notifications, `inventory/restocked` job (HRN-116) — DONE

`src/features/stock-alerts/service.ts` (added `notifyBackInStock` alongside the existing Phase 2
`subscribeStockAlert`), `src/lib/inngest/functions/stock-back-in-stock.ts`. Committed `7979135`,
pushed — no sibling overlap this round.

## Task 13 — Account deletion request, sign-in cancellation, `users/scrub-deleted` job (HRN-117) — DONE

`src/features/users/{service,dto,schemas,actions,index}.ts`,
`src/lib/inngest/functions/users-scrub-deleted.ts`, one line in `src/lib/auth.ts`'s
`events.signIn`. Committed `c5c9576`, pushed.

- `requestAccountDeletion`'s `ctx.userId` check uses the established "if (ctx.userId === null)
  throw" pattern (`src/features/wishlist/actions.ts`) instead of a non-null assertion.
- `AddressDTO` not duplicated in `users/dto.ts`: it already exists in
  `src/features/checkout/dto.ts` (sibling built it since this plan was written).
- `src/lib/auth.ts`'s `events.signIn` edit was a single added line
  (`cancelAccountDeletion(user.id)`) — checked `git log` first, no recent sibling activity on
  that file, so went ahead directly rather than asking (it is a shared auth file, not
  order/payment/checkout-shaped).

## Task 14 — Order read models: `listMyOrders`, `getOrderTracking` (HRN-118) — DONE, narrowed

`src/features/orders/queries.ts`. Committed `fbfa0ba`, pushed.

The sibling had already built `OrderDetailDTO`/`toOrderDetailDTO`/`getOrder`/`cancelMyOrder` with
full IDOR protection (`assertOrderAccess`, `isOrderOwner`) since this plan was written — that is
this task's `getOrderDetail` equivalent, already tested in
`tests/integration/orders/actions.test.ts`. Did not duplicate any of it. Only built the two
genuinely-missing pieces: `listMyOrders` (account orders list) and `getOrderTracking` (public
guest tracking by order number + phone). Reused existing primitives instead of reinventing:
`maskPhone` (`src/lib/logger.ts`), `isCancellableByCustomer` (`state-machine.ts`, the plan's
invented `canCustomerCancel` under a different name), `storage.publicUrl()`
(`src/lib/providers.ts`, the real Supabase Storage URL shape — the plan's naive
`https://${host}/${key}` would have been wrong).

## Task 15 — `listMyOrders` and `trackOrderPublic` actions (HRN-119) — DONE, narrowed

`src/features/orders/{actions,schemas}.ts`. Committed `7a9d901`, pushed.

`getOrder`/`cancelMyOrder` already existed and already cover this task's IDOR requirements and
cancellation flow (cancellation already stamps `Order.cancelReason` inside `transition()` —
nothing extra needed). Only added the two missing thin action wrappers.

**Deliberately not built**: the plan's `tests/integration/action-ctx.ts` (`callAs` harness) and
the `globalThis.__HH_TEST_CTX__` branch it needs added to `src/lib/action.ts`. That file backs
every Server Action in the app, and no existing code adds a test-context escape hatch to it — the
sibling's own order/payment action tests bypass `createAction` and call the underlying service
functions directly with an explicit `access` parameter instead (see `retryPaymentService`'s own
tests). The two new actions here have no logic beyond what Task 14's queries already cover, so
skipped building new shared test infrastructure for them and flagged the call instead of making
it unilaterally. `trackOrderPublicSchema` also has no token field — `verifyHuman(ctx)` is the
invisible BotID check (RECONCILIATION's dead-turnstile ruling), not the plan's token-based one.

## Task 16 — `OrderTimeline` component (HRN-120) — DONE

`src/components/orders/order-timeline.tsx`. Committed `c552f98`, merged with the sibling's
`reverseForOrder` wiring commit (the Task 8 follow-up, now resolved — no action needed from this
worker), pushed `2348cd8`. Full gate green (455 unit, 353 integration across 53 files, 533 i18n
keys).

- `messages/{en,so}.json` already had an `order.status.*` namespace with all 9 `OrderStatus`
  labels (sibling, checkout confirmation UI) — reused it instead of creating a duplicate
  `account.status.*` as the plan assumed; only added `order.timeline`/`order.shipmentStatus`.
- File is kebab-case (`order-timeline.tsx`) per RECONCILIATION A7, not the plan's
  `OrderTimeline.tsx`. Real Tailwind utility classes used throughout (`border-hairline`,
  `text-ink-2/3`, `bg-primary`, `ring-card`, with `dark:` variants) instead of the plan's
  invented `border-line`/`bg-[var(--color-accent)]`/`ring-[var(--color-bg)]`.
- `ShipmentEvent.status` is free text, not an enum, and next-intl's `t()` has no verified
  `{ fallback }` option — added a small membership check against the known 5-value set instead.

**Note on `reverseForOrder`**: the supervisor confirmed the sibling made that edit directly in
`src/features/orders/service.ts`'s `transition()`, so the Task 8 follow-up flagged earlier is
now fully resolved.

## Task 17 — Public order tracking page `/[locale]/track` (HRN-121) — DONE

`src/components/track/{track-form,track-result}.tsx`, `src/app/[locale]/(shop)/track/page.tsx`.
Committed `699853f`, pushed — no sibling overlap this round. Full gate green (458 unit, 353
integration across 53 files, 542 i18n keys).

- No `BotIdClient` / client-side bot token anywhere in this codebase — `verifyHuman(ctx)` is the
  invisible, server-side BotID check, already wired into `trackOrderPublic` (Task 15). Dropped the
  plan's entire client token-widget flow; submit is disabled until the order number and phone are
  both present/valid instead.
- `PhoneInput`'s real signature (`{label, defaultCountry, onChange: (v: {e164, valid}) => void,
  name, ...}`) is nothing like the plan's assumed `<PhoneInput id value onChange required />` —
  `TrackForm`'s phone state and handler shaped to match the real component.
- `errors.ORDER_NOT_FOUND` (404) already existed in `errors.ts` and both locale files; nothing to
  add there.
- Reused `order.status.*`/`OrderTimeline` from Task 16 (`useTranslations('order')`, not the plan's
  invented `account` namespace); kebab-case files per RECONCILIATION A7; real Tailwind utility
  classes with `dark:` variants. Added only a new top-level `track` namespace to both locale files.

## Tasks 18+19 — Account layout/overview, orders list/detail/cancel (HRN-122, HRN-123) — DONE

`src/components/account/{account-nav,order-list,order-detail,cancel-order-button}.tsx`,
`src/app/[locale]/(account)/layout.tsx`, `(account)/account/page.tsx`,
`(account)/account/orders/page.tsx`, `(account)/account/orders/[orderNumber]/page.tsx`.
Committed `8c764ba`, merged with the sibling's concurrent Phase 3 commits (DeliveryStep/
AddressForm/PickupPicker, then PaymentMethodPicker/LoyaltySlider/PaymentStep/ReviewStep/
PayClient) — no overlap, clean fast-forwards each time. Pushed.

- `getLoyaltySummary`, `listMyOrders`, `getOrder`/`cancelMyOrder` (IDOR-checked via
  `assertOrderAccess`) and the `OrderSummaryDTO`/`OrderDetailDTO` types all already existed from
  earlier tasks/the sibling's Phase 3 work — reused as-is, no invented `getOrderDetail` wrapper.
  `order-detail.tsx`'s page calls `getOrder` (the real Server Action) directly rather than a
  separate DB ownership check, since `assertOrderAccess` already 404s both "doesn't exist" and
  "isn't yours" the same way.
- `Button` has no `destructive` variant in this app (only primary/ink/outline/ghost/whatsapp) —
  the cancel-confirm button uses `variant="primary"` with a `bg-danger` override.
- No reusable `Pagination` component exists anywhere (only unused shadcn primitives) — built a
  small inline pager in the orders list page instead of a new shared component.
- `OrderDetail` is an async Server Component (not `'use client'` like the plan assumed) so it can
  resolve item image URLs via `storage.publicUrl()` directly; only `CancelOrderButton` and the
  already-client `OrderTimeline` are client children of it.
- Two `no-restricted-syntax` (literal JSX text) fixes: date/item-count and pickup name/city are
  JS-joined strings instead of literal `·`/`,` separators in JSX; order quantity (`× N`) is now a
  real `account.orders.quantity` message key.
- Minor pre-existing fix: `wishlist/page.tsx`'s own `<h1>` demoted to `<h2>`, since it's now
  nested under the new `(account)` layout's `<h1>`.

**Real build-breaking bug found and fixed, unrelated to this task's own code but blocking
`pnpm build` for the whole app** (discovered because this is the first task in the phase that
needed to run it): `@/features/orders` and `@/features/users` are barrel modules re-exporting
both `'use server'` actions (`actions.ts`) and plain server-only service code (`service.ts`,
which pulls in `next/headers` via the cart feature, or `crypto`/`twilio` via notifications).
Next's RSC client-boundary webpack check evaluates a *whole barrel* for any `'use client'`
importer — only a file whose own top literally carries `'use server'` gets the
server-reference-stub treatment, not a re-export reached through an intermediate barrel.
`track-form.tsx` (Task 17) importing `trackOrderPublic` from the barrel, `cancel-order-button.tsx`
(this task) importing `cancelMyOrder` from it, and the pre-existing `country-switcher.tsx`
importing `setCountryPreference` from the `@/features/users` barrel (broken by Task 13 adding
`service.ts`'s Node-builtin-importing code to that same barrel) all failed `pnpm build` with
"next/headers in a Client Component" / "Module not found: net/tls/fs" errors. Fixed by importing
the actions directly from `@/features/orders/actions` / `@/features/users/actions` in all three
client components, and updating the two affected unit tests' `vi.mock` paths to match. Grepped
the whole codebase for any other `'use client'` file with a *value* (not type-only) import from
either barrel — found none; confirmed clean with a full `pnpm build` (30/30 static pages).

Full gate green: typecheck, lint, 485 unit tests, 353 integration tests (53 files), i18n:check
(586 keys, both locales), and a full production build.

## Task 20 — Address book (HRN-124) — DONE

`src/features/users/{schemas,dto,service,actions,index}.ts`,
`src/components/account/{address-form,address-list}.tsx`,
`src/app/[locale]/(account)/account/addresses/page.tsx`. Committed `8674b42`, merged with the
sibling's Phase 3 confirmation-page commit (HRN-100) — no overlap. Pushed.

- Reused the real `addressInputSchema`/`AddressDTO`/`AddressInput` from
  `@/features/checkout/{schemas,dto}.ts` instead of inventing parallel ones. Its `phone` field
  already requires valid E.164 (checked via libphonenumber-js) — the real `PhoneInput` component
  normalises to E.164 client-side before submit (confirmed against the sibling's just-built
  checkout `AddressForm`, same schema + `PhoneInput` pattern) — so there is no second
  `normalisePhone()` call in `upsertAddressService`, unlike the plan's literal code.
- `toAddressDTO` is a small intentional duplicate of `checkout/service.ts`'s own private helper of
  the same name (trivial 1:1 field copy) rather than an export-only edit to the sibling's
  actively-developed file.
- `z.string().cuid()` → `z.cuid2()`: deprecated, and every other schema validating a
  Prisma-generated id in this codebase already uses `z.cuid2()`.
- City/country fields are native `<select>`s (matching the sibling's checkout `AddressForm`
  convention) instead of the plan's shadcn `Select`. `Button` has no `destructive` variant —
  delete/cancel use `variant="ghost"` with a `text-danger` override.

## Invoice-PDF attachment follow-up (Task 5) — DONE

Phase 3 Task 28 (`renderInvoicePdf`) landed on this branch, so wired it into `dispatch()`:
a paid order's PDF is now attached to its `ORDER_CONFIRMED` email, reusing the exact
cache-or-render logic `GET /api/invoices/[orderId]` already uses. Committed `f086fd0`, pushed.

**Flagged, not fixed**: the ORDER_CONFIRMED push inside `orders/service.ts`'s `transition()`
doesn't set `orderId` on the notification (unlike the `orders-post-payment` job's push, which
does), so that synchronous confirmation path won't get an invoice attached yet — needs a one-line
`orderId: order.id` addition in the sibling's file.

## Task 21 — Profile settings, verified phone change, notification prefs (HRN-125) — DONE

`src/features/users/{schemas,service,actions,index}.ts`,
`src/components/account/{profile-form,phone-change-dialog,notification-prefs-form}.tsx`,
`src/app/[locale]/(account)/account/{settings,notifications}/page.tsx`. Committed `4c131bb`,
pushed — no sibling overlap this round.

- The real OTP module (Phase 0) exports `requestOtp`/`verifyOtp`, not the plan's
  `issueOtp`/`verifyOtpCode`. `requestOtp` needs an `ip` (threaded from `ctx.ip`) and already
  rate-limits by phone and by ip internally — no second action-level rate limit added on top.
  `verifyOtp` always throws on failure, no boolean-returning path to also handle.
- `PhoneInput`/`OtpInput`'s real signatures (no `value`/`id` props, callback-based) are nothing
  like the plan's assumed controlled-input versions — `PhoneChangeDialog` shaped to match.
- `z.string().email()` → `z.email()` (deprecated). Locale `<option>` labels moved into a small
  object outside JSX (matching `LocaleSwitcher`'s own convention) to dodge the literal-JSX-text
  lint rule. All three client components import their actions from `@/features/users/actions`
  directly, not the barrel. Native `<select>`s for locale/currency, matching every other switcher
  in this codebase.

## Task 22 — Loyalty balance, expiry warning and ledger page (HRN-126) — DONE

`src/features/loyalty/{actions,index}.ts`, `src/components/account/loyalty-ledger.tsx`,
`src/app/[locale]/(account)/account/loyalty/page.tsx`. Committed `b0d7ab2`, pushed — no sibling
overlap this round.

**Real bug found and fixed in the plan's own literal code**: "100 points = USD 1 ⇒ 1 point = 1
USD cent" (the comment is right), but the plan's `worth` calculation was
`Math.floor(balance / 100) * 100`, which rounds the balance DOWN to the nearest whole dollar
before formatting it as cents — a 1299-point balance would render as $12.00, not $12.99. Since
1 point already equals 1 cent, the balance needs no conversion at all; confirmed against the
plan's own test fixture, which asserts $12.99 and only passes with the direct mapping.

## Task 23 — Delete-account confirmation flow in settings (HRN-127) — DONE

`src/components/account/delete-account-dialog.tsx`, modified
`src/app/[locale]/(account)/account/settings/page.tsx`. Committed `dc240ed`, pushed — no sibling
overlap this round.

- No `next-auth/react` `SessionProvider` exists anywhere in this codebase; the established
  convention (`AccountMenu`) is a server-side `signOutAction` wrapper around Auth.js v5's own
  `signOut({redirectTo})` — used directly here (imported from `@/features/auth/actions`, not the
  narrower `@/features/auth/client` barrel, since it's a `'use server'` export) instead of the
  plan's `signOut` from `next-auth/react`.
- `DeleteAccountDialog` takes a pre-computed `scrubAt` (ISO string or null), not
  `deletionRequestedAt` plus a client-side day-count add: the settings page (a Server Component)
  computes it from `DELETION_GRACE_DAYS`, so the client component never needs to import anything
  from `users/service.ts` — which pulls in `node:crypto` and would otherwise re-trigger the exact
  barrel-import build break fixed in Task 18 (the supervisor and the sibling both independently
  flagged that same already-fixed issue again while this task was in progress — confirmed still
  green, replied to both).

## Task 24 — `review` upload purpose on `/api/uploads/sign` (HRN-128) — DONE

`src/app/api/uploads/sign/route.ts`, `src/features/media/schemas.ts`. Committed `428c7e9`, merged
with the sibling's e2e-journey commits and their own progress-note update — no overlap. Pushed.

There was no existing stub at all (not even from Phase 0/1) — built both files from scratch.
Reused `UPLOAD_CONTENT_TYPES`/`UPLOAD_MAX_BYTES` (`@/lib/storage/ports.ts`) and `ROLE_RANK`
(`@/lib/action.ts`) instead of redefining them; used the `rateLimit()` wrapper instead of
`limiters[name].limit()` directly, since `limiters` is `null` in fake/test mode and would have
thrown; `z.cuid2()` instead of the deprecated `z.string().cuid()`.

## Task 25 — Reviews backend: eligibility, submission, rating recompute, helpful votes, listing (HRN-129) — DONE

`src/features/reviews/{dto,schemas,service,queries,actions,index}.ts`. Committed `f553a4d`,
pushed — no sibling overlap this round. Phase 5's moderation flow calls
`recomputeRating(productId, tx)` inside its own transaction; exported for that purpose.

- No BotID token field anywhere — `verifyHuman(ctx)` from `@/lib/human` is the invisible,
  server-side check, not the plan's `@/lib/turnstile` token-based one (which still exists with
  its own passing unit test but is superseded dead code nothing else imports).
- `z.string().cuid()` → `z.cuid2()` throughout.
- `listReviewsQuery`'s `votes` include always filters by `viewerId ?? '__no_viewer__'` (a sentinel
  that can never match a real id) instead of a ternary-shaped `include`, which would make
  Prisma's return type a union needing an `as never` cast as the plan's own code does.
- `ORDER_BY` is typed `Record<ReviewSort, ...>`, not `Record<string, ...>`, so indexing it never
  needs a `?? ORDER_BY.recent!` fallback (non-null assertions are forbidden outside `tests/`).

## Task 26 — Reviews UI: summary bars, list, write-review form, product page tab (HRN-130) — DONE

`src/components/reviews/{review-summary,review-list,review-card,write-review-form,
review-image-upload,helpful-button,reviews-tab}.tsx`, modified `product-detail-view.tsx` and the
product page. Committed `0745c2b`, pushed — no sibling overlap this round.

- The real product page already has a `Tabs` structure (built by an earlier phase) with a
  "reviews" tab showing a `reviewsComingSoon` placeholder — added one `reviewsSlot` prop to
  `ProductDetailView` and replaced the placeholder with it, instead of building a new Tabs system
  as the plan assumed. Reused the page's existing `resolveRequestContext()` `userId` instead of a
  second `auth()` call.
- No BotID client widget anywhere — dropped entirely, same as every other BotID-gated form.
- `RatingStars` turned out to be an async Server Component — can't render inline from a `'use
  client'` file, so `ReviewSummary`/`ReviewCard` render their own small inline star display.
- `review-list.tsx`'s `REVIEW_SORTS` import from the `@/features/reviews` barrel broke
  `pnpm build` (net/tls/fs via twilio, through the barrel's `service.ts`) — caught by the build
  itself; fixed by importing from `@/features/reviews/schemas` directly, the same barrel-import
  trap fixed repeatedly earlier in this phase.

## Task 27 — Product Q&A feature and tab (HRN-131) — DONE

`src/features/questions/{dto,schemas,service,queries,actions,index}.ts`,
`src/components/questions/{ask-question-form,questions-tab}.tsx`, modified
`product-detail-view.tsx` and the product page (one new `questionsSlot` prop, same pattern as
Task 26's `reviewsSlot`). Committed `2bf6d3e`, pushed — no sibling overlap this round.

- `z.cuid2()` throughout; dropped `import 'server-only'`; reused `displayAuthorName` from
  `@/features/reviews` (safe — both are server-only modules, never reaching a client bundle).
- No `callAs` harness — tested `askQuestionService`/`listQuestionsQuery` directly; dropped the
  plan's "rejects an anonymous asker" case since that's purely `createAction`'s own auth gate.
- `AskQuestionForm` imports `askQuestion` from `@/features/questions/actions` directly, not the
  barrel — same barrel-import trap fixed repeatedly this phase.

## Remaining tasks

Tasks 28–29 of `docs/plans/phase-04-notifications-account.md` (e2e journeys 6–8, final phase
gate). Continuing in order.

Worth a heads-up to the supervisor: any future `'use client'` component that needs a Server Action
from `@/features/orders` or `@/features/users` must import it from the `actions` submodule
directly, not the barrel, or `pnpm build` will break the same way again.
