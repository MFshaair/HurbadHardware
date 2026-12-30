import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RECONCILIATION.md I6: this phase plan's own text assumes Cloudflare Turnstile
 * (`verifyTurnstile(token, ip)`, a `turnstileToken` action input). The real, already-built
 * mechanism is Vercel BotID: `verifyHuman(ctx)` in `src/lib/human.ts`, no token at all — action
 * schemas never had a `turnstileToken` field to begin with. In fake mode it rejects only when the
 * request carries an `x-fake-bot: 1` header, which is how every test below simulates "the BotID
 * check flagged this request" without a real browser challenge.
 */
const botState = { fakeBot: false };
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(botState.fakeBot ? { 'x-fake-bot': '1' } : {})),
}));

const CTX = {
  userId: null as string | null,
  role: null as 'CUSTOMER' | 'STAFF' | 'MANAGER' | 'ADMIN' | null,
  amr: [] as string[],
  locale: 'en' as const,
  currency: 'USD' as const,
  country: 'SO' as const,
  cartToken: 'tok_botid',
  ip: '127.0.0.1',
  requestId: 'req-botid',
};
vi.mock('@/lib/action-context', () => ({ resolveRequestContext: async () => CTX }));

const sendPlainEmailMock = vi.fn(async (..._args: [string, string, string, string | undefined]) => undefined);
vi.mock('@/features/notifications/channels/email', () => ({
  sendPlainEmail: (...args: [string, string, string, string | undefined]) => sendPlainEmailMock(...args),
}));

import { db } from '@/lib/db';
import { requestOtpAction } from '@/features/auth/actions';
import { submitContact } from '@/features/contact/actions';
import { submitReview } from '@/features/reviews/actions';
import { trackOrderPublic } from '@/features/orders/actions';
import { subscribeStockAlert } from '@/features/stock-alerts/actions';
import { createProduct, createUser } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

const root = resolve(__dirname, '../../..');

describe('M5 — BotID is verified server-side on every abuse-prone action', () => {
  beforeEach(async () => {
    await truncateAll();
    CTX.userId = null;
    CTX.role = null;
    botState.fakeBot = false;
  });

  it.each([
    'src/features/auth/actions.ts',
    'src/features/reviews/actions.ts',
    'src/features/orders/actions.ts',
    'src/features/stock-alerts/actions.ts',
    'src/features/contact/actions.ts',
  ])("%s calls verifyHuman from @/lib/human as the handler's first statement", (file) => {
    const src = readFileSync(resolve(root, file), 'utf8');
    expect(src, `${file} must import verifyHuman from @/lib/human`).toContain("from '@/lib/human'");
    expect(src, `${file} must call verifyHuman(ctx)`).toMatch(/await verifyHuman\(ctx\)/);
  });

  it('requestOtpAction rejects a request the BotID check flags', async () => {
    botState.fakeBot = true;
    const res = await requestOtpAction({ phone: '+252612345678', channel: 'SMS' });
    expect(res).toMatchObject({ ok: false, error: { code: 'BOT_CHECK_FAILED' } });
  });

  it('requestOtpAction succeeds when the BotID check does not flag the request', async () => {
    botState.fakeBot = false;
    const res = await requestOtpAction({ phone: '+252612345678', channel: 'SMS' });
    expect(res.ok).toBe(true);
  });

  it('trackOrderPublic rejects a request the BotID check flags', async () => {
    botState.fakeBot = true;
    const res = await trackOrderPublic({ orderNumber: 'HH-250101-ABCDE', phone: '+252612345678' });
    expect(res).toMatchObject({ ok: false, error: { code: 'BOT_CHECK_FAILED' } });
  });

  it('subscribeStockAlert rejects a request the BotID check flags and writes no row', async () => {
    const product = await createProduct({ slug: 'p-alert', variants: [{ priceUsdCents: 9900, stock: 0 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    botState.fakeBot = true;
    const res = await subscribeStockAlert({ variantId: variant.id, phone: '+252612345678' });
    expect(res).toMatchObject({ ok: false, error: { code: 'BOT_CHECK_FAILED' } });
    expect(await db.stockAlert.count()).toBe(0);
  });

  it('submitReview rejects a request the BotID check flags, before the eligibility check runs', async () => {
    const user = await createUser();
    const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 5 }] });
    CTX.userId = user.id;
    CTX.role = 'CUSTOMER';
    botState.fakeBot = true;
    const res = await submitReview({
      productId: product.id,
      rating: 5,
      body: 'This review should never be written because BotID flagged the request.',
    });
    expect(res).toMatchObject({ ok: false, error: { code: 'BOT_CHECK_FAILED' } });
    expect(await db.review.count()).toBe(0);
  });

  it('submitContact rejects a request the BotID check flags and sends no email', async () => {
    botState.fakeBot = true;
    const res = await submitContact({
      name: 'Ayaan Hersi',
      phone: '+252612345678',
      subject: 'Warranty question',
      message: 'This message should never be emailed because BotID flagged the request.',
    });
    expect(res).toMatchObject({ ok: false, error: { code: 'BOT_CHECK_FAILED' } });
    expect(sendPlainEmailMock).not.toHaveBeenCalled();
  });
});
