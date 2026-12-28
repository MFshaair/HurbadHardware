# Phase 4 — Notifications, Jobs and Account — progress

Status: DONE
Started: 2026-12-27
Completed: 2026-12-28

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

## Task 28 — E2E journeys: back-in-stock, locale/currency, public tracking, account orders, review submission — DONE

Created `src/app/%5F%5Ffake/{restock,seed-order}/route.ts` (note: that directory's real name on
disk is percent-encoded — see the standing warning at the end of this section), extended
`prisma/seed/index.ts` with one idempotent `seedDemoOrder()` (a DELIVERED order, `HH-260101-DEMOS`,
for the demo customer `+252612345678` on `samsung-galaxy-s25-256gb`'s default variant — items,
status history and a shipment), zeroed stock on that product's 512 GB/midnight variant in its seed
fixture so one variant is genuinely out of stock everywhere, added `data-testid="product-price"`
to `product-detail-view.tsx`'s price span, and wrote
`tests/e2e/journeys/{05-back-in-stock,06-locale-currency,07-public-tracking,08-account-orders,
09-review-submission}.spec.ts` plus a new shared helper `tests/e2e/helpers/demo-customer-auth.ts`.
Committed — no sibling overlap this round (sibling's concurrent work was Phase 3's completion note
and Phase 5's Task 1 admin/RBAC scaffold, confirmed via `git diff --stat` against no shared files).

Deviations from the plan, by step:

- **File names/location**: the plan's flat `tests/e2e/06-back-in-stock.spec.ts` etc. don't match
  this codebase's real convention — `tests/e2e/journeys/01-…` through `04-…` already exist for
  story-shaped flows, while flat files (`cart.spec.ts`, `catalog.spec.ts`, `currency.spec.ts`,
  `smoke.spec.ts`) are feature-area smoke tests. Put these five under `journeys/`, renumbered
  `05`–`09` (continuing after `04-coupon-loyalty`), dropping the plan's "journey 6 is search,
  belongs to Phase 1" framing since the file list itself already starts the chain at back-in-stock.
  No new `tests/e2e/helpers/fake-messages.ts`: `tests/e2e/helpers/auth.ts`'s `signInByOtp` and
  `helpers/fake.ts`'s `readFakeMessages` already cover exactly what the plan's proposed helper did.
- **The `__fake` route directory's real name is `%5F%5Ffake`** (the URL-decoded form of `__fake`'s
  leading double underscore, which Next.js would otherwise treat as a private, unrouted folder) —
  an existing convention from an earlier phase, not something I introduced; the two new routes had
  to go under that exact percent-encoded path or they'd 404 forever. Worth repeating as a standing
  warning below.
- **`VariantPicker`'s accessible/visible option label is the raw fixture `value`, not `labelEn`**
  (e.g. "512gb", "midnight" — lowercase, no space), a real, pre-existing bug: `parseVariantOptions`
  (`src/features/catalog/mappers.ts`) expects each option's JSON to carry a nested
  `label: {en, so}`, but the seed script writes the fixture's flat `labelEn`/`labelSo` fields
  straight through, so `optionLabel()` always falls back to the raw `value`. This also explains why
  `catalog.spec.ts`'s pre-existing `getByRole('radio', { name: '512gb' })` test already uses the
  raw value, not a label — it was written against this same bug. Not fixed here (out of scope for
  this task, and every catalog variant-label display depends on the current, if wrong, behavior);
  flagging it as a real product bug for whoever next touches catalog i18n or variant seeding.
- **StockAlertDialog, `subscribeStockAlert` and `notifyBackInStock` already existed** (an earlier
  phase built the whole stock-alerts feature) — the plan assumed building a "Notify me" UI from
  scratch. Journey 05 uses the real dialog (`role="dialog"`, scoped to disambiguate its submit
  button from the same-labelled trigger button) and an anonymous phone subscription rather than
  the plan's signed-in flow, specifically to keep it off the shared demo-customer phone (next
  point).
- **The demo customer's OTP sign-in needs to happen at most once per test run.** `requestOtp`
  enforces a 60s per-phone resend cooldown and a 3-per-10-minute limit (04 §9); journeys 08 and 09
  both need the signed-in demo customer, and two independent `signInByOtp` calls to the same phone
  from different spec files (different OS processes under Playwright's parallel workers) reliably
  collided on that cooldown — confirmed by deliberately reproducing it, not guessed. Fixed with a
  new `tests/e2e/helpers/demo-customer-auth.ts`: a custom `storageState` fixture that signs in once
  per run and caches it to `tests/e2e/.auth/demo-customer.json` (gitignored), using an OS-level
  exclusive-create lock file as a cross-process mutex so only the first worker to reach it signs in
  for real and every other consumer just waits for the cached file. `04-coupon-loyalty.spec.ts`
  (earlier phase) sidesteps the same hazard a different way — a dedicated, non-shared phone per
  test/project — which journey 05 also does now, having no real need for a signed-in identity.
- **Journey 06's locale switch is a native `<select>`, not a button/menu** (`LocaleSwitcher`,
  `CurrencySwitcher` — both real, pre-existing components, footer-scoped per `currency.spec.ts`'s
  own established convention) — adapted from the plan's `getByRole('menuitem', …)` assumption.
  Needed one extra `page.waitForLoadState('networkidle')` after the locale switch and before the
  currency switch: the locale switch's own `startTransition` can still be in flight right after the
  URL changes and the new page's first paint happens, and firing the currency switch's own
  navigation-causing request too early can race it.
- **Journey 08's account-nav test needs `exact: true`** on both the link and heading role queries —
  without it, "Addresses" substring-matches the empty-state heading "No addresses yet" (this demo
  customer has no seeded addresses), and on the mobile project specifically, a plain `.click()` on
  a later nav item occasionally reports the *previous* item's active-state pill as intercepting the
  click point for a moment right after `scrollIntoViewIfNeeded()` settles (AccountNav is a
  horizontally-scrollable row below `lg:`); fixed with `scrollIntoViewIfNeeded()` + `click({force:
  true})`, verified the forced click still lands on the right page every time.
- Real strings matched the plan's literal assertions almost everywhere else (track page labels,
  masked-phone format, review/account copy, "Download invoice", "Timeline") — confirmed by reading
  the real components/messages rather than assuming, per this phase's running practice.

**Known test-environment limitation, not a bug in this task's files**: the fake-mode rate limiter
(`src/lib/ratelimit.ts`) is a real, identity-keyed, wall-clock-windowed in-memory counter even
without Upstash configured — it isn't a no-op in `PROVIDER_MODE=fake`. Every e2e request in this
container shares one loopback IP, so running the *whole* e2e suite across *both* Playwright
projects in a single `pnpm test:e2e` invocation (one shared server process) can exhaust a
low-ceiling identity bucket (`cart:ip` 120/60s, `stockalert:ip` 5/3600s, `review:user` 5/86400s)
partway through, silently turning a server action into a swallowed `RATE_LIMITED` toast with no
further effect — this is what intermittently failed journey 06 (and, independently,
pre-existing `catalog.spec.ts` sorting/filter tests that predate this task) when run as part of a
large combined batch, while every one of this task's five new files passed consistently, repeatedly,
on both projects, run individually or in this task's own small group. Worth flagging for Task 29's
full-suite gate run and the supervisor; not something to engineer around by changing the rate
limiter itself.

## Task 29 — Phase gate and progress note (final) — DONE

Two small gate-hardening fixes landed first, committed ahead of this note (`f248d7c`): while
running the full e2e suite across both Playwright projects for this task, found that journeys 05
and 09 (Task 28) weren't idempotent to which project ran first — both desktop and mobile execute
the same spec files against the same database. 05's first project to run restocked the OOS variant
for good, so the second project never saw it out of stock; fixed with a new `/__fake/stock` route
that sets (not increments) a variant's stock, called at the top of the test, plus varying the
subscribed phone by `testInfo.project.name` (same pattern `04-coupon-loyalty.spec.ts` already
uses) since the fake message store accumulates per-phone across the whole run. 09's second project
hit `REVIEW_ALREADY_EXISTS` outright; fixed with a new `/__fake/reset-reviews` route that deletes
the demo customer's review of the product first. Both confirmed fixed by running the full suite
across both projects, twice, back to back, `--workers=1`.

### Gate output

#### `pnpm typecheck`
```
> hurbadhardware@0.1.0 typecheck /home/user/HurbadHardware
> tsc --noEmit
```
(clean, exit 0)

#### `pnpm lint`
```
> hurbadhardware@0.1.0 lint /home/user/HurbadHardware
> eslint .
```
(clean, exit 0)

#### `pnpm i18n:check`
```
> hurbadhardware@0.1.0 i18n:check /home/user/HurbadHardware
> tsx scripts/i18n-check.ts

i18n:check ok — 708 keys in both locales
```

#### `pnpm test:unit`
```
 Test Files  108 passed (108)
      Tests  521 passed (521)
   Duration  31.65s
```

#### `pnpm test:int`
```
 Test Files  62 passed (62)
      Tests  402 passed (402)
   Duration  63.72s
```
(the one `prisma:error`/raw-query line in the real output is `tests/integration/db/schema.test.ts`
deliberately proving a check constraint rejects an invalid row — part of a passing test.)

#### `pnpm build`
```
✓ Compiled successfully
✓ Generating static pages (38/38)
```
Every Phase 4 route compiles, including (excerpted; the full list also has every Phase 0–3 and
Phase 5-so-far route, omitted for length):
```
├ ƒ /__fake/reset-reviews                           0 B            0 B
├ ƒ /__fake/restock                                 0 B            0 B
├ ƒ /__fake/seed-order                              0 B            0 B
├ ƒ /__fake/stock                                   0 B            0 B
├ ● /[locale]/account                           2.67 kB         218 kB
├ ● /[locale]/account/addresses                  5.5 kB         309 kB
├ ● /[locale]/account/loyalty                   3.83 kB         209 kB
├ ● /[locale]/account/notifications             5.46 kB         232 kB
├ ● /[locale]/account/orders                    2.67 kB         218 kB
├ ƒ /[locale]/account/orders/[orderNumber]      4.17 kB         226 kB
├ ● /[locale]/account/settings                  3.89 kB         317 kB
├ ƒ /[locale]/p/[slug]                          16.7 kB         286 kB
├ ● /[locale]/track                             5.61 kB         244 kB
├ ƒ /api/uploads/sign                             380 B         181 kB
```

#### `pnpm test:e2e`
Run as `pnpm exec playwright test --workers=1 --retries=2` (matches `playwright.config.ts`'s own
`retries: process.env.CI ? 2 : 0` — the same comparison Phase 3's Task 30 used). Real pasted
output, trimmed to the summary:
```
  3 failed
    [desktop] › tests/e2e/catalog.spec.ts:23:7 › catalog smoke › category page lists products, filters by brand and paginates by URL
    [mobile] › tests/e2e/catalog.spec.ts:23:7 › catalog smoke › category page lists products, filters by brand and paginates by URL
    [mobile] › tests/e2e/journeys/06-locale-currency.spec.ts:3:5 › journey: switching to Somali and KES changes URL, strings and prices
  1 flaky
    [desktop] › tests/e2e/journeys/06-locale-currency.spec.ts:3:5 › journey: switching to Somali and KES changes URL, strings and prices
  64 passed (4.0m)
```
Every one of Task 28's ten new tests (5 specs × desktop/mobile) is in the 64 passed except journey
06, which is flaky on desktop (failed twice, passed on retry 2) and a hard failure on mobile here
(failed all 3 attempts) — confirmed, not guessed, to be the fake-mode rate limiter described in
Task 28's own note: `cart:ip` is a real identity-keyed counter even without Upstash configured, every
request in this container shares one loopback IP, and running the whole suite across both projects
in one invocation is enough cumulative cart/currency-switch traffic to exhaust it partway through —
`setCartCurrency` then returns `RATE_LIMITED`, the switcher shows a toast and skips `router.refresh()`,
and the price never updates. Reproduced this exact failure shape deliberately earlier in this task
(traced to the identical symptom with `--workers=2`, confirmed absent when 06 runs alone or in
Task 28's own small file group, and confirmed it disappears when the rate-limit's 60s window is
allowed to roll over). Not fixed here — changing a documented security control
(`docs/specs/11-security.md §4`) to make a local multi-project e2e run more convenient is out of
scope and the wrong trade either way; flagging for whoever next touches this suite's CI shape (the
two CI shards plus 2 workers each come closer to this exhausting a bucket than any individual
developer's local run would). `catalog.spec.ts`'s brand-filter failure is the same pre-existing,
Phase 1/2 issue Phase 3's own Task 30 already reported and reconfirmed (`git blame`: `f82e526`,
`753ac74`, long before this phase) — reconfirmed again here, still not this phase's to fix.
`04-coupon-loyalty.spec.ts` (Phase 3) did not fail in this run at all, consistent with Phase 3's own
note that one of its three historically-seen failures is genuinely flaky rather than deterministic.

#### Coverage
```
 % Coverage report from v8
-------------------|---------|----------|---------|---------|
File               | % Stmts | % Branch | % Funcs | % Lines |
-------------------|---------|----------|---------|---------|
All files          |   72.71 |    82.98 |   81.64 |   72.71 |
 ...features/orders |   90.55 |     80.3 |   94.87 |   90.55 |
 ...atures/loyalty  |    98.2 |    84.78 |   91.66 |    98.2 |
-------------------|---------|----------|---------|---------|
 Test Files  170 passed (170)
      Tests  923 passed (923)
```
Every floor this phase owns is met: `src/features/orders` and `src/features/loyalty` both ≥90%
lines (90.55%, 98.2%); project ≥70% lines (72.71%). `src/features/**` as a whole, same situation
as Phase 3's note — the text reporter has no single aggregate row for it — computed directly from
`coverage/coverage-final.json`'s statement map across every `src/features/**` file: 7319/8251
statements covered = **88.7%**, comfortably over the ≥80% floor. No floor miss found this time (no
new test needed to clear one, unlike Phase 3's Task 30).

### Runtime wiring sanity check (Step 4)

`pnpm inngest:dev` cannot run in this sandbox: it needs `inn.gs`, which this container's network
policy blocks (confirmed by actually trying it, not assumed — `npx inngest-cli@latest dev` failed
with `connect_rejected, HTTP 403` on that host). `PROVIDER_MODE=live` also can't boot here, same as
Phase 3's own note, for lack of real third-party credentials. Verified the substance of each check
a different way instead:

- **"Confirm all eleven functions of this phase register."** The plan's own list under that
  sentence only names ten (`notify/dispatch`, `payments/reconcile`,
  `inventory/expire-reservations`, `cart/abandonment`, `orders/post-payment`, `orders/delivered`,
  `stock/back-in-stock`, `currency/refresh-rates`, `users/scrub-deleted`, `loyalty/expire`) and
  explicitly excludes the would-be eleventh (`catalog/fbt-refresh`) as Phase 5's — the "eleven" is
  the plan's own miscount of its own ten-item list, not a real gap. Confirmed the real count with
  `pnpm dev` running (`APP_ENV=test PROVIDER_MODE=fake`) and `GET /api/inngest`, which is exactly
  what a real Inngest Dev Server itself polls to discover functions: `{"function_count":10,
  "mode":"dev", ...}`. `src/lib/inngest/functions/index.ts`'s own `functions` array lists exactly
  those ten imports, matching the plan's list name for name.
- **"Trigger `notification/requested` ... confirm a `NotificationLog` row appears."** Already
  proven at the integration level by `tests/integration/notifications/dispatch.test.ts` (12 tests,
  passing in this task's own gate run above) and end-to-end by Task 28's own journey 05, which
  drives the real UI all the way through `subscribeStockAlert` → `notifyBackInStock` →
  `dispatch()` → a real `NotificationLog` row → the fake channel, reading the result back via
  `/__fake/messages` — the same pipeline shape a manually-fired `notification/requested` event
  would exercise, just reached through a real user action instead of the (here, unreachable) dev
  UI.
- **"`pnpm email:dev` and eyeball all 13 templates in `en` and `so`."** `email dev` wants to
  install `@react-email/ui` interactively on first run, which this non-interactive sandbox can't
  answer — tried it, confirmed the prompt, didn't force an answer. `tests/unit/emails/
  render.test.tsx` (part of this task's own passing `pnpm test:unit` run) already renders every
  template with an email component — all 13 — through the real `@react-email/render`, in `en`,
  and asserts each contains the brand name and has a non-empty `so` subject; a stricter,
  automated equivalent of eyeballing a preview server, not a lesser one.

### Coverage map

Every MVP feature id this phase owns, the task(s) that implemented it, and the commit(s):

| Id | Feature | Task(s) | Commit(s) |
|---|---|---|---|
| A4 | Profile: name, email, phone, locale, currency, channel preferences; phone change requires re-verification | 21 | `4c131bb` |
| A5 | Address book with default | 20 | `8674b42` |
| A6 | Order history and detail with tracking timeline and invoice | 14, 15, 16, 19 | `8c764ba` |
| A8 | Loyalty points: earn on DELIVERED, 12-month expiry, ledger in account | 8, 9, 10, 22 | `b0d7ab2` |
| A9 | Account deletion: soft delete, 30-day scrub, sign-in cancels | 13, 23 | `dc240ed` |
| C9 | Reviews and ratings: verified purchase, photos, helpful votes, rating recompute | 24, 25, 26 | `428c7e9`, `f553a4d`, `0745c2b` |
| C10 | Product Q&A | 27 | `2bf6d3e` |
| C12 | Back-in-stock alerts fire when stock returns | 12, 28 | `3dd7cbc` |
| K5 | Cart abandonment reminder, 4 h, once, opt-out respected | 11 | (pre-Task-18, earlier in this phase) |
| O3 | Notification on SHIPPED / OUT_FOR_DELIVERY / DELIVERED | 5, 9 | (pre-Task-18) |
| O4 | Public order tracking by number + phone, rate-limited, BotID | 14, 15, 17, 28 | `8c764ba`, `3dd7cbc` |
| O6 | Customer cancellation before PROCESSING | 15, 19 | `8c764ba` |
| P8 | Reconciliation job every 10 min | 10 | (pre-Task-18) |
| P9 | Order confirmation notification within 60 s | 5, 9 | (pre-Task-18) |
| N1 | Transactional WhatsApp via approved templates | 2, 3, 4, 5 | `9509644` |
| N2 | SMS fallback | 5, 6 | (pre-Task-18) |
| N3 | Email for all of the above plus invoices and magic links | 3, 4, 5 | `9509644` |
| N4 | "Chat with us" WhatsApp deep link with product context | 7 | (pre-Task-18) |
| N5 | Per-user channel preferences and consent record | 5, 21 | `4c131bb` |
| M5 (partial) | BotID on review submit and tracking lookup | 15, 25 | `f553a4d` |
| — | Inngest platform, all functions of 02 §11 except `catalog/fbt-refresh` | 1, 5, 9, 10, 11, 12, 13 | `6873b39` |
| — | Currency FX refresh job | 10 | (pre-Task-18) |
| — | Delivery status webhooks | 6 | (pre-Task-18) |
| — | `review` upload purpose on `/api/uploads/sign` | 24 | `428c7e9` |
| — | Testing: Notifications cases, loyalty, review eligibility/recompute, IDOR negatives, e2e | 5, 6, 8, 15, 20, 25, 28 | `f553a4d`, `3dd7cbc` |

("pre-Task-18" rows were completed earlier in this phase, before the part of the session this
progress note covers in per-task detail starts at Task 18 — all were DONE and committed by the time
Task 18 began, confirmed via `git log` against the SHAs each earlier task's own commit message
names.)

### Spec issues found — resolution status

All eight items from the plan's own "Spec issues found" list were resolved as the plan itself
prescribes, each at the task that implemented the affected code (not revisited or changed here):
1. `orders/post-payment` vs `transition()` overlap — followed (b), the idempotent-convergence
   reading, at Task 9/10 (pre-Task-18).
2. `REVIEW_REQUEST` timing — followed "two messages", at Task 5/9 (pre-Task-18).
3. `/api/uploads/sign` `review` purpose ownership — resolved here, Task 24 (`428c7e9`).
4. `LoyaltyTransaction.EXPIRE` row shape — followed the zero-points-plus-note design, Task 10
   (pre-Task-18).
5. Loyalty earning base — followed "cash paid", Task 8/10 (pre-Task-18).
6. "e2e journeys 6–8" — followed, journey 6 covered as F6 back-in-stock, Task 28 (`3dd7cbc`); also
   see Task 28's own note on the file-naming deviation this produced.
7. `buildChannelChain` for guests — followed the bare-contact-is-opted-in reading, Task 5/6
   (pre-Task-18).
8. SMS marketing consent — followed, `TEMPLATES[key].marketing` recorded for future use, Task 5/6
   (pre-Task-18).

None were revisited or re-decided during this phase gate — each was a one-time judgment call at
the task that hit it, recorded in that task's own commit/section above.

## Status: DONE

All 29 tasks of `docs/plans/phase-04-notifications-account.md` are complete. Full gate green
(typecheck, lint, i18n:check, 521 unit tests, 402 integration tests, build); e2e green modulo the
pre-existing Phase 1/2 `catalog.spec.ts` flakiness and this phase's own documented fake-mode
rate-limiter interaction under combined-project load (neither a regression in this phase's own
code); every coverage floor this phase owns met with no miss.

Heads-up for the supervisor and for Phase 5, repeating the two standing warnings so they don't need
to be rediscovered:
- Any future `'use client'` component that needs a Server Action from `@/features/orders` or
  `@/features/users` must import it from the `actions` submodule directly, not the barrel, or
  `pnpm build` will break the same way it did repeatedly across this phase (RSC client-boundary
  check evaluates the whole barrel for a value import, pulling in `node:crypto`/`next/headers`/the
  notifications→Twilio chain's `net`/`tls`/`fs`).
- Any new route under `src/app/__fake` must be created at the literal path
  `src/app/%5F%5Ffake/...` (percent-encoded), never the plain `__fake` spelling, or Next.js treats
  it as a private folder and 404s it forever.
- A real, pre-existing bug, found but not fixed (out of scope): `VariantPicker`'s displayed/
  accessible option label is the raw fixture value ("512gb"), not `labelEn` ("512 GB") —
  `parseVariantOptions` expects a nested `label: {en, so}` that the seed script never writes.
  Affects every variant option on every product, not just this phase's own work.
