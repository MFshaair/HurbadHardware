// 11-security.md §11 checklist: "CSRF: Server Actions (Next.js origin check) + sameSite=lax;
// webhook routes are the only unauthenticated POSTs."
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { globSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

/**
 * Route handlers that are allowed to accept POST without going through a Server Action
 * (11 §5 webhooks are the literal "unauthenticated" case; `uploads/sign` is session-authenticated
 * inline and relies on the session cookie's `sameSite=lax` — verified below — for its CSRF
 * protection instead of `createAction`'s origin check, since it must stay a Route Handler to
 * return a presigned-upload response shape rather than an ActionResult).
 */
const ALLOWED_NON_ACTION_POST = new Set([
  'src/app/api/webhooks/waafipay/route.ts',
  'src/app/api/webhooks/mpesa/route.ts',
  'src/app/api/webhooks/telebirr/route.ts',
  'src/app/api/webhooks/stripe/route.ts',
  'src/app/api/webhooks/twilio/route.ts',
  'src/app/api/webhooks/resend/route.ts',
  'src/app/api/inngest/route.ts',
  'src/app/api/auth/[...nextauth]/route.ts',
  'src/app/api/ai/chat/route.ts', // rate-limited by cart token / user (04 §12); streams SSE, can't return an ActionResult
  'src/app/api/uploads/sign/route.ts', // auth() checked inline (401 UNAUTHENTICATED); sameSite=lax blocks cross-site POST
]);

describe('CSRF posture (11 §11)', () => {
  it('the only POST route handlers are the allowlisted ones', () => {
    const routes = globSync('src/app/api/**/route.ts', { cwd: root }).map((p) => p.split('\\').join('/'));
    const posting = routes.filter((p) => /export\s+(async\s+)?(const|function)\s+POST/.test(read(p)));
    const unexpected = posting.filter((p) => !ALLOWED_NON_ACTION_POST.has(p));
    expect(unexpected).toEqual([]);
  });

  it('every webhook route verifies its provider signature before doing work (11 §5)', () => {
    const webhooks = globSync('src/app/api/webhooks/*/route.ts', { cwd: root }).map((p) =>
      p.split('\\').join('/'),
    );
    expect(webhooks.length).toBeGreaterThanOrEqual(6);
    for (const file of webhooks) {
      const src = read(file);
      // handleWebhook() runs provider.verifyWebhook(); Twilio/Resend verify inline.
      expect(src).toMatch(/handleWebhook|verifySignature|validateRequest|Webhook\(/);
      expect(src).toContain("dynamic = 'force-dynamic'");
      expect(src).toMatch(/maxDuration\s*=\s*30/);
    }
  });

  it('no server action file bypasses createAction', () => {
    const actionFiles = globSync('src/features/**/*actions.ts', { cwd: root }).map((p) =>
      p.split('\\').join('/'),
    );
    expect(actionFiles.length).toBeGreaterThan(0);
    for (const file of actionFiles) {
      const src = read(file);
      expect(src).toContain("'use server'");
      // A local factory function (e.g. `reports-actions.ts`'s `exportAction`) that itself calls
      // `createAction(...)` in its body counts as createAction too — it exists only to avoid
      // repeating the same options object across several near-identical actions.
      const localFactories = new Set(
        [...src.matchAll(/function\s+(\w+)\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/g)]
          .filter(([, , body]) => body && /\bcreateAction\s*\(/.test(body))
          .map(([, name]) => name),
      );
      const exported = [...src.matchAll(/export\s+const\s+(\w+)\s*=\s*([A-Za-z_]\w*)/g)];
      for (const [, name, factory] of exported) {
        expect
          .soft(
            factory === 'createAction' || localFactories.has(factory),
            `${file}: ${name} must be created with createAction (directly or via a local factory that calls it)`,
          )
          .toBe(true);
      }
    }
  });

  it('the session cookie is httpOnly, sameSite=lax and __Secure- prefixed in production (11 §1)', async () => {
    const src = read('src/lib/auth.ts');
    expect(src).toMatch(/sameSite:\s*'lax'/);
    expect(src).toMatch(/httpOnly:\s*true/);
    expect(src).toMatch(/__Secure-.*authjs\.session-token/);
    // The 30-day value itself is the named constant SESSION_MAX_AGE_CUSTOMER (auth.config.ts).
    expect(src).toMatch(/maxAge:\s*SESSION_MAX_AGE_CUSTOMER/);
    const configSrc = read('src/lib/auth.config.ts');
    expect(configSrc).toMatch(/SESSION_MAX_AGE_CUSTOMER\s*=\s*(30\s*\*\s*24\s*\*\s*60\s*\*\s*60|2592000)/);
  });

  it('the cart cookie is httpOnly and sameSite=lax (02 §10)', () => {
    const src = read('src/lib/cookies.ts');
    expect(src).toContain('hh_cart');
    expect(src).toMatch(/sameSite:\s*'lax'/);
    expect(src).toMatch(/httpOnly:\s*true/);
  });
});
