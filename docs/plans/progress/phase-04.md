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

## Remaining tasks

Tasks 6–29 of `docs/plans/phase-04-notifications-account.md` (webhooks, WhatsApp link/button,
loyalty completion, Inngest cron/post-payment/delivered/back-in-stock functions, account
deletion/scrub job, order DTOs/queries/actions, OrderTimeline, public tracking page, account
pages, reviews, Q&A, e2e journeys 6–8, final phase gate). Continuing in order; will flag the
pending invoice-attachment follow-up again once Task 28 (sibling's Phase 3 scope) ships.
