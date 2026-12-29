# Phase 6 — Modern Platform Features — progress

Status: IN PROGRESS
Started: 2026-12-29

Working alongside a sibling worker on Phase 5 (admin) on the same branch. Per the supervisor's
standing instruction, file-overlap risk with that worker is checked before each task (`git fetch`
+ `git diff --stat`) and any genuine conflict or destructive/high-stakes action is escalated;
everything else proceeds autonomously, with judgment calls documented here rather than asked about
in advance.

**Standing note, confirmed from `docs/plans/RECONCILIATION.md` I6 before Task 1 even started**:
this plan's own text assumes Cloudflare Turnstile (`TurnstileWidget`, `verifyHuman(token, ip)` in
`src/lib/turnstile.ts`, a client BotID token). The real, already-built BotID is **Vercel BotID**:
`verifyHuman(ctx?: Pick<ActionContext, 'ip'>): Promise<void>` in `src/lib/human.ts`, invisible
(`checkBotId()`), no client token, no widget beyond `<BotIdClient protect={[...]}/>` already
mounted in the root layout (`src/components/forms/bot-id-client.tsx`) since Phase 0. Confirmed by
reading both files directly: `src/lib/turnstile.ts`'s token-based `verifyHuman(token, ip)` still
exists with its own passing unit test, but is dead code nothing else imports — the same finding
already recorded in Phase 4's own progress note for `submitReview`/`trackOrderPublic`. Every task
below that mentions Turnstile, a BotID token, or `src/components/turnstile-widget.tsx` is adapted
to the real `@/lib/human` shape; RECONCILIATION.md explicitly renames this phase's own Task 15 to
"BotID on every abuse-prone action" for exactly this reason. Not repeating this note at every task
that touches it — see each task's own section for the specific adaptation.

## Task 1 — Re-read rules, install dependencies, verify prerequisites — DONE

`tests/unit/phase6-prereqs.test.ts`, deps (`@anthropic-ai/sdk`, `@serwist/next`, `serwist`,
`schema-dts`, `@next/bundle-analyzer`), `prisma/seed/fixtures/products/tecno-spark-30-5g.json`,
`src/features/checkout/{service,index}.ts` (new `listDeliveryZones` export).

- The prerequisite test's own file paths needed several adaptations to the real repo layout, same
  "prerequisite mismatch" pattern as every other phase: `src/components/markdown.tsx` →
  `src/components/ui/markdown.tsx`; `src/components/turnstile-widget.tsx` →
  `src/components/forms/bot-id-client.tsx` (see the standing BotID note above);
  `src/components/catalog/add-to-cart-button.tsx` → `src/components/cart/add-to-cart-button.tsx`;
  `src/app/[locale]/(shop)/p/[slug]/page.tsx` → `(product)/p/[slug]/page.tsx`;
  `src/components/store-context.tsx` → `src/components/layout/store-context.tsx`;
  `tests/e2e/helpers.ts` → `tests/e2e/helpers/auth.ts`; the catalog export check uses the real
  names (`getProductCards`, not `listProducts` — both actually exist, used the one Task 3 needs).
- **`contact:ip` and the `turnstile.ts` helper already exist** (both from Phase 0/4) — Steps 4–7
  are no-ops, confirmed by reading the files and running their existing tests rather than assumed.
- **`listDeliveryZones` genuinely did not exist** — `getCheckoutState()` queries
  `db.deliveryZone` inline and was never exposed standalone. Added
  `listDeliveryZones(country: CountryCode, locale: Locale = 'en'): Promise<ZoneDTO[]>` to
  `checkout/service.ts` (reusing the existing private `toZoneDTO` helper) and exported it — a
  genuinely new, small addition, not a signature mismatch to adapt around. Deviates from the
  plan's stated one-argument signature by adding an optional `locale` parameter, since `ZoneDTO`'s
  `name` field needs one to resolve `nameEn`/`nameSo` and the plan's own tool-handler code reads
  `z.name` directly with no separate translation step; Task 3 passes `ctx.locale` explicitly.
- **The seed product check found a genuine gap**: no existing ACTIVE smartphone has `network`
  including `5g` priced ≤ USD 300 (the flagship Galaxy S25 is the only 5G phone, at $1,299).
  Added `tecno-spark-30-5g` (ACTIVE, network `["4g","5g"]`, default variant $249) per the plan's
  own spec, confirmed present after `pnpm db:seed` via a direct `psql` query. This changes the
  seed's total product count from 40 to 41 — updated `tests/integration/seed/seed.test.ts`'s
  assertion and `docs/specs/03-data-model.md §6`'s count accordingly (both the actual data and its
  own documentation, not just one).
- Full gate green: typecheck, lint, 554 unit tests, 407 integration tests, i18n:check (708 keys),
  build.
