# Phase 5 — Admin Dashboard — progress

Status: IN PROGRESS
Started: 2026-12-28

Rules re-read before starting: `docs/plans/RECONCILIATION.md` (full), `docs/plans/phase-05-admin.md`
Prerequisites/File map (lines 1–111). Logged incrementally, one section per task, same convention
as Phase 3's progress note (not written fresh only at the end).

Not starting Phase 4 — that phase belongs to the concurrent sibling worker (Worker A), per the
supervisor's standing instruction after Phase 3 closed. This file covers only Phase 5.

## Task 1 — RBAC helpers, admin layout gate, integration test harness (HRN-135) — DONE

Commit: `71ac307`

**Real architecture is not session/Session-object-driven the way the plan assumes for ordinary
action-level RBAC** — `createAction({ auth: 'staff'|'manager'|'admin', ... })` in `src/lib/action.ts`
already enforces per-action RBAC via its own `ROLE_RANK`/`hasStrongAmr` and the plain
`ActionContext` (`userId`, `role`, `amr`, ...) built by `resolveRequestContext()`, not a next-auth
`Session`. `src/lib/auth-rbac.ts` reuses that same `ROLE_RANK`/`hasStrongAmr` (re-exported) instead
of duplicating them, and adds only what's genuinely new: `roleRank()`, `getAdminSession()` and
`requireRole()` — needed because the admin **layout** (an RSC, not a Server Action) has no
`createAction` wrapper to lean on, and because the layout gate deliberately re-reads role straight
from the DB on every render (not trusted from the session JWT's possibly-stale claim), which
`createAction` does not do. `getAdminSession()` does use the real next-auth `Session` type (via
`auth()` directly) since `src/types/next-auth.d.ts` already augments `Session.user` with `role`/
`amr`, so the plan's assumption holds for this one function specifically.

**Test harness deviates from the plan's own draft**: the plan's `tests/integration/admin-ctx.ts`
stubs `next/headers`/`next/cache` piecemeal and mocks only `@/lib/auth`. Every future admin Server
Action in this phase goes through `createAction()`, which resolves its context via
`resolveRequestContext()` — and five already-existing integration test files
(`cart/actions.test.ts`, `wishlist/queries.test.ts`, `orders/actions-wrappers.test.ts`,
`catalog/views.test.ts`, `orders/invoice.test.ts`) all mock `@/lib/action-context`'s
`resolveRequestContext` wholesale rather than stub `next/headers` underneath it. Followed that
established, already-proven pattern instead: `callAs()`/`mockSession()` drive both a mocked
`auth()` (for `getAdminSession()`) and a mocked `resolveRequestContext()` (for every
`createAction`-wrapped admin action from Task 2 onward) off one shared `current` session object.

**Fixed while writing the layout-gate test**: the plan's own `FakeSession` type puts `amr` on the
session root (`{user:{...}, amr:[...]}`), but the real `next-auth` type augmentation puts it on
`session.user.amr` (confirmed in `src/types/next-auth.d.ts` and `auth.ts`'s session callback).
Nested `amr` under `user` in the test fixture to match production, not the other way round —
caught by the 4th test actually failing (`requireRole` redirecting instead of throwing FORBIDDEN)
before being fixed, not assumed correct from the plan's listing.

`AdminSidebar`/`AdminTopbar`/`AdminShortcuts` are empty-shell stand-ins per the plan's own
instruction, replaced in Task 2. `AdminError`'s Sentry import is the real named export
(`import { captureException } from '@sentry/nextjs'`, confirmed from the existing
`src/components/layout/error-state.tsx`), not the plan's guessed `import * as Sentry`; it is a
hand-written, locale-free admin version rather than a reuse of `ErrorState` (which is
locale/`next-intl`/`useStore`-bound and wouldn't suit the unprefixed, English-only `/admin` area
per the Global Constraints section).

Verification: `pnpm typecheck && pnpm lint` clean; `pnpm test:unit` 104 files/510 tests; `pnpm
test:int` 61 files/400 tests, all green.
