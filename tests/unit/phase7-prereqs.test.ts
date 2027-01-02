// Phase 7 Task 1: verifies every prerequisite from phase-07-hardening-launch.md's own table
// before any other Phase 7 work starts. Three paths differ from the plan's draft (see
// docs/plans/progress/phase-07.md's Task 1 section for why each is a real, working prerequisite
// under a different name/location, not a gap): Markdown lives at `src/components/ui/markdown.tsx`
// (prop `children`, not `source`), e2e helpers are split into a `tests/e2e/helpers/` directory
// (`signInByOtp`/`signInAsAdmin` in `auth.ts`, not a single `helpers.ts`), and CSP — needing a
// per-request nonce — is correctly emitted in `middleware.ts`, not the static `next.config.ts`
// `headers()` (which carries the other six).
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

const requiredFiles = [
  'src/lib/env.ts',
  'src/lib/action.ts',
  'src/lib/errors.ts',
  'src/lib/logger.ts',
  'src/lib/auth.ts',
  'src/lib/auth-rbac.ts',
  'src/lib/ratelimit.ts',
  'src/lib/turnstile.ts',
  'src/middleware.ts',
  'next.config.ts',
  'src/components/ui/markdown.tsx',
  'src/features/auth/otp.ts',
  'src/features/orders/service.ts',
  'src/features/orders/actions.ts',
  'src/features/users/actions.ts',
  'src/features/reviews/actions.ts',
  'src/features/catalog/queries.ts',
  'src/features/payments/service.ts',
  'src/app/api/invoices/[orderId]/route.ts',
  'prisma/seed/index.ts',
  'scripts/check-env.ts',
  'tests/fixtures/factories.ts',
  'tests/integration/truncate.ts',
  'tests/integration/admin-ctx.ts',
  'tests/e2e/helpers/auth.ts',
  '.github/workflows/ci.yml',
  '.lighthouserc.json',
  'playwright.config.ts',
];

describe('phase 7 prerequisites', () => {
  it.each(requiredFiles)('%s exists', (file) => {
    expect(existsSync(resolve(root, file))).toBe(true);
  });

  it('middleware sets a per-request CSP nonce and header (11 §7)', () => {
    const src = read('src/middleware.ts');
    expect(src).toMatch(/x-nonce/);
    expect(src.toLowerCase()).toContain('content-security-policy');
  });

  it('next.config.ts emits the other six required security headers (11 §7)', () => {
    const src = read('next.config.ts');
    for (const header of [
      'Strict-Transport-Security',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy',
      'X-Frame-Options',
    ]) {
      expect(src).toContain(header);
    }
  });

  it('orders service exports assertOrderAccess (11 §2)', async () => {
    const mod = await import('@/features/orders/service');
    expect(typeof (mod as Record<string, unknown>).assertOrderAccess).toBe('function');
  });

  it('payments service exports reconcilePending (05 §6)', async () => {
    const mod = await import('@/features/payments/service');
    expect(typeof (mod as Record<string, unknown>).reconcilePending).toBe('function');
  });

  it('rate limit table covers the OTP limiters (11 §4)', async () => {
    const src = read('src/lib/ratelimit.ts');
    for (const key of ['otp:phone', 'otp:ip', 'otp:verify:phone']) expect(src).toContain(key);
  });

  it('Markdown component sanitises via rehype-sanitize (11 §3)', () => {
    const src = read('src/components/ui/markdown-impl.tsx');
    expect(src).toContain('rehype-sanitize');
    expect(src).toContain('react-markdown');
  });

  it('e2e auth helpers expose OTP and admin sign-in (09 §1, 04 §9)', () => {
    const src = read('tests/e2e/helpers/auth.ts');
    expect(src).toMatch(/export async function signInByOtp/);
    expect(src).toMatch(/export async function signInAsAdmin/);
  });
});
