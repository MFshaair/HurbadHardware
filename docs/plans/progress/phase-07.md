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
