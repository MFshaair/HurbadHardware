# Phase 7 — Hardening and Launch — progress

Status: IN PROGRESS
Started: 2027-01-02

Rules re-read before starting: `docs/README.md` "Rules for the implementing model",
`docs/plans/00-phases.md` "Cross-phase rules", `docs/plans/phase-07-hardening-launch.md` Global
Constraints and Prerequisites. Logged incrementally, one section per task, same convention as
Phases 3 and 5's progress notes.

## Task 1 — Re-read the rules, verify prerequisites, add the phase scripts — DONE

Commit: (this task's own commit, see below)

Wrote `tests/unit/phase7-prereqs.test.ts` per the plan's own draft, then verified every row before
trusting it. Three of the plan's assumed paths don't match the real codebase — each checked
individually before concluding it's a real, working prerequisite under a different name/location,
not a gap to stop and report:

1. **`src/components/Markdown.tsx` doesn't exist; the real component is
   `src/components/ui/markdown.tsx`** (a `next/dynamic` wrapper around
   `src/components/ui/markdown-impl.tsx`, which does import `react-markdown` and
   `rehype-sanitize` exactly as `11-security.md §3` requires). Its prop is `children: string`, not
   `source`. Confirmed it's the real, already-in-use component (not a coincidentally-similar
   stand-in) via three real call sites: `MarkdownField.tsx`, `assistant-message.tsx`, and the
   product detail page. Test updated to read the real path and check for the two sanitizing
   imports rather than the prop name.

2. **`tests/e2e/helpers.ts` doesn't exist; e2e helpers are split into a `tests/e2e/helpers/`
   directory** (`auth.ts`, `checkout.ts`, `demo-customer-auth.ts`, `fake.ts` — the same directory
   this whole project's e2e suite, including Phase 5's `admin-journey.spec.ts`, already imports
   from). `auth.ts` exports `signInByOtp` (the plan's draft calls it `signInWithOtp` — same
   behaviour, different name) and `signInAsAdmin`. Test updated to read `tests/e2e/helpers/auth.ts`
   and check for both real export names.

3. **`next.config.ts` does not contain the literal string `Content-Security-Policy`** — and that's
   correct, not missing. CSP needs a per-request nonce (`11-security.md §7`), which a static
   `next.config.ts` `headers()` function cannot produce; the Prerequisites table's own "Middleware"
   row already says the nonce lives in `src/middleware.ts`, which is exactly where the CSP header
   itself is set too (`res.headers.set('content-security-policy', csp)`, built by
   `src/lib/csp.ts`'s `buildCsp(nonce, ...)`). The plan's own Task 1 test draft checks for CSP in
   the wrong file. Split the test in two: `next.config.ts` is checked for the other six static
   headers (Strict-Transport-Security, X-Content-Type-Options, Referrer-Policy, Permissions-Policy,
   X-Frame-Options), and `src/middleware.ts` is checked for both `x-nonce` and a (case-insensitive)
   `content-security-policy` header set.

All other 24 required files and every named export (`assertOrderAccess`, `reconcilePending`, the
three OTP rate-limit keys) matched the plan exactly. `pnpm exec vitest run
tests/unit/phase7-prereqs.test.ts --project unit`: 35/35 pass.

Added the phase's scripts to `package.json` (`check:secrets`, `check:sql`, `check:audit`,
`check:ssrf`, `security:all`, `ops:reconcile`, `verify:vercel`, `verify:monitoring`,
`test:e2e:matrix`) — registered now, each script file created in the task that owns it, per the
plan's own note that `security:all` only becomes runnable at Task 11.

Also pulled in Worker A's Phase 6 completion up through its own Task 23 (accessibility sweep) —
Phase 6's own Task 24 (phase gate) had not yet landed on the shared branch at the time this task
started; nothing in this phase's Prerequisites table depends on anything Phase 6 added (the table
is entirely Phase 0–5 infrastructure), so this did not block starting Phase 7's own Task 1, per the
table's framing ("Phases 0–6 delivered rows 0–6 of `00-phases.md`" — the concrete file/export list
it gives is what Task 1 actually checks, and every one of those already existed before Phase 6
started).

Verification: `pnpm exec vitest run tests/unit/phase7-prereqs.test.ts --project unit` 35/35 pass;
`pnpm typecheck && pnpm lint && pnpm test:unit` clean, 139 files/713 tests (includes Worker A's
Phase 6 additions merged in before this task started).

**Update**: shortly after this task's own commit, Worker A pushed Phase 6's Task 24 (phase gate) —
Phase 6 is now fully complete (`docs/plans/progress/phase-06.md`: "ALL 24 TASKS DONE"). Merged that
in (one `package.json` conflict — both phases added new script entries in the same spot; kept both
sets, no lockfile change, no `pnpm install` needed), re-ran the full gate clean (139 files/713
tests), and pushed. Phase 7 proceeds with both a verified-complete Phase 6 and this task's own
prerequisite check satisfied.

## Task 2 — IDOR negative suite — DONE

Wrote `tests/integration/security/ctx.ts` and `tests/integration/security/idor.test.ts` per the
plan's draft, adapting it in several places where the real codebase differs from the plan's
assumption — each checked against real source before changing the test, not guessed:

- **The harness mocks `@/lib/action-context`'s `resolveRequestContext` directly, not
  `next/headers`'s `cookies()`/`headers()`.** `tests/integration/admin-ctx.ts`'s own comment names
  this as the established, already-proven pattern ("the pattern already established by
  `cart/actions.test.ts`, `wishlist/queries.test.ts` and `orders/actions-wrappers.test.ts`"), and
  `createAction` (`src/lib/action.ts`) does call `resolveRequestContext` directly — mocking it is
  both simpler and the codebase's own convention, so the harness follows that instead of the plan's
  draft.
- **`toggleWishlist`/`getWishlist` live in `src/features/wishlist/{actions,queries}.ts`**, not
  `users/actions.ts` or `catalog/actions.ts` as the plan guessed. `getWishlist()` itself is a plain
  query function (no `createAction` wrapper, no input, returns the array directly, not an
  `ActionResult`) that reads the current user from `resolveRequestContext()` and returns `[]` for a
  guest rather than throwing — a real, safe design choice (no data ever leaks, it just hands back
  an empty list), so the test asserts `[]` for a guest read instead of the plan's `UNAUTHENTICATED`
  expectation. `toggleWishlist` (a real `createAction`, `auth: 'user'`) still correctly throws
  `UNAUTHENTICATED` for a guest mutate — that assertion needed no change.
- **There is no `adminGetOrder` action.** The admin order detail page's data query
  (`getAdminOrder` in `src/features/orders/admin-detail-query.ts`) takes the actor as a plain
  argument and performs no role check itself — the real access-control point is
  `getAdminSession()` (`src/lib/auth-rbac.ts`), called once at the top of
  `src/app/admin/orders/[id]/page.tsx`, exactly the same gate Phase 5's
  `tests/integration/admin/layout-gate.test.ts` already tests. Replaced the `adminGetOrder` calls
  with direct `getAdminSession()` assertions (and added the matching `next/navigation` `redirect`
  mock to `ctx.ts`, the same pattern `layout-gate.test.ts` uses) rather than inventing a
  per-order-read action that doesn't exist.
- **`adminSetUserRole` lives in `src/features/admin/settings-actions.ts`**, not
  `users/admin-actions.ts`.
- **`upsertAddressSchema`'s street-line field is `street`, not `line1`** (`addressInputSchema` in
  `src/features/checkout/schemas.ts`: `fullName, phone, country, city, district, street, landmark,
  directions`).
- **`createOrder`/`createProduct` factory signatures**: `createOrder` takes one options object with
  `status` as a field, not `createOrder('STATUS', {...})`; `createProduct`'s `variants` is an array
  of `{ priceUsdCents, stock, ... }` specs, not a bare count — the same factory-signature mismatch
  this whole project's test drafts have carried since Phase 3.

Every IDOR case in the adapted suite passed on the first real run (no production defect found —
every ownership predicate the plan's checklist item cares about was already correctly scoped by
`userId`/`cartToken` in its `where` clause, or gated by `assertOrderAccess`/`getAdminSession`).

Verification: `pnpm exec vitest run tests/integration/security/idor.test.ts --project integration`
15/15 pass; `pnpm typecheck && pnpm lint` clean; full `pnpm test:int` 87 files/519 tests (no
regression from the new `next/navigation`/`@/lib/action-context` mocks in this file alone — they're
installed per-file via `installActorMocks()`, not globally).

## Task 3 — CSRF verification — DONE

Wrote `tests/integration/security/csrf.test.ts` per the plan's draft, with two real adaptations and
one genuine production fix:

1. **`src/app/api/uploads/sign/route.ts` is a real, non-webhook POST route handler the plan's
   allowlist doesn't mention.** It's authenticated inline (`auth()`, returns `UNAUTHENTICATED` 401
   without a session) rather than wrapped in `createAction` — it has to stay a Route Handler
   because it returns a presigned-upload response shape (`{ url, key, publicUrl }`), not an
   `ActionResult`. Its CSRF protection comes from the session cookie's `sameSite=lax` (verified by
   this same test's session-cookie assertion), which blocks the cookie from being attached to a
   cross-site POST. Added it to the allowlist (renamed `ALLOWED_UNAUTHENTICATED_POST` to
   `ALLOWED_NON_ACTION_POST` since it isn't actually unauthenticated) with a one-line comment
   naming both of those facts, per the plan's own Step 3 option (b).
2. **`src/features/admin/reports-actions.ts`'s four CSV-export actions are produced by a local
   `exportAction(report)` factory function that itself calls `createAction(...)`**, not by calling
   `createAction` inline at each export site — a legitimate DRY helper (avoids repeating the same
   options object four times), not a CSRF bypass. The plan's own regex only captures the immediate
   right-hand-side identifier of `export const X = Y`, so it can't tell `exportAction(...)` apart
   from a real bypass. Extended the check to also recognise a locally-defined factory function
   whose own body calls `createAction(`, rather than failing a file that's actually safe.
3. **The session cookie's `httpOnly`/`sameSite=lax`/`__Secure-` prefix were entirely implicit** —
   inherited from Auth.js v5's own secure-by-default cookie policy (`@auth/core`'s
   `defaultCookies()`), with no `cookies:` block in `authConfig` (`src/lib/auth.ts`) writing any of
   this out. The checklist item wants this property *proven*, which an implicit library default
   can't be (short of grep-testing a vendored dependency's internals, which breaks on every
   upgrade) — and relying on an upgrade never silently changing security-critical cookie behaviour
   is exactly the kind of gap Phase 7 hardening exists to close. Added an explicit `cookies:
   { sessionToken: {...} } ` block to `authConfig`, copying Auth.js's own verified default values
   (`httpOnly: true`, `sameSite: 'lax'`, `__Secure-` prefix gated on `env.APP_ENV === 'production'`
   exactly like the project's existing production-only checks elsewhere in `env.ts`, `maxAge:
   SESSION_MAX_AGE_CUSTOMER`) rather than inventing new values — behaviourally identical to what
   Auth.js already did implicitly, now explicit and test-locked. Verified no regression: the full
   `pnpm test:int` (including `auth/sign-in.test.ts`) and `pnpm build` both still pass.

Verification: `pnpm exec vitest run tests/integration/security/csrf.test.ts --project integration`
5/5 pass; `pnpm typecheck && pnpm lint` clean; `pnpm test:unit` 140 files/740 tests; `pnpm test:int`
88 files/524 tests; `pnpm build` clean (run because `src/lib/auth.ts` changed).

## Task 4 — Markdown sanitisation against an XSS payload corpus — DONE

Wrote `tests/unit/security/xss-payloads.ts` (20 payloads + 5 safe-content cases) and
`tests/unit/components/markdown-sanitise.test.tsx` per the plan's draft, importing the real
component (`Markdown` from `src/components/ui/markdown-impl.tsx`, `children` prop) instead of the
plan's assumed `src/components/Markdown.tsx`/`source` prop (see Task 1's reconciliation note — same
real path, reused here). **No payload escaped the existing sanitiser and no production code change
was needed** — the component's existing `rehype-sanitize` schema (GitHub schema minus
`img`/`input`/`script`/`style`/`iframe`, `href` protocols restricted to http/https/mailto) already
neutralises every payload in the corpus; `object`/`embed`/`form`/`meta`/`base`/`style` tags are
already excluded by `rehype-sanitize`'s own default allowlist-based schema (anything not
explicitly permitted is dropped, so there was never a need to additionally list them).

One test-corpus fix, not a production fix: the malformed self-closing `<svg/onload=alert(1)>`
payload isn't syntax micromark recognises as an HTML tag, so it renders as escaped text
(`&lt;svg/onload=alert(1)&gt;`) rather than being parsed into a live element at all — no attribute
is ever created (confirmed by the same test's separate "no element carries an `on*` attribute"
structural check, which already covers the real security property). The literal word "onload"
surviving as inert, escaped page text isn't a vulnerability, so dropped it from that one payload's
`mustNotContain` list (kept `<svg`, which correctly never appears unescaped).

The `dangerouslySetInnerHTML` sink-audit assertion (plan's Step 4) also needed adapting: there is no
single `src/components/seo/JsonLd.tsx` component — all 5 real `dangerouslySetInnerHTML` call sites
(3 in the product page, 1 each in the home and category pages) are inlined JSON-LD `<script>` tags
that each call a shared `jsonLdScript()` helper (`src/lib/seo.ts`), which already escapes every `<`
(`JSON.stringify(data).replace(/</g, '\\u003c')` — a stricter, more complete escape than the plan's
suggested `</`-only pattern). Rewrote the check to assert every `dangerouslySetInnerHTML={...}` call
site in the codebase is fed by `jsonLdScript(`, rather than hardcoding a component allowlist that
doesn't match the real file layout.

Verification: `pnpm exec vitest run tests/unit/components/markdown-sanitise.test.tsx --project
unit` 27/27 pass (20 payloads + 5 safe + 2 structural); `pnpm typecheck && pnpm lint` clean;
`pnpm test:unit` 140 files/740 tests (included in the Task 3 run above, since both were verified
together).
