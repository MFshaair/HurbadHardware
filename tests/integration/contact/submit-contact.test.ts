import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMemoryKv } from '@/lib/redis';
import { truncateAll } from '../truncate';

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
  cartToken: 'tok_contact',
  ip: '203.0.113.9',
  requestId: 'req-contact',
};
vi.mock('@/lib/action-context', () => ({ resolveRequestContext: async () => CTX }));

const sendPlainEmailMock = vi.fn(async (..._args: [string, string, string, string | undefined]) => undefined);
vi.mock('@/features/notifications/channels/email', () => ({
  sendPlainEmail: (...a: [string, string, string, string | undefined]) => sendPlainEmailMock(...a),
}));

import { submitContact } from '@/features/contact';

const valid = {
  name: 'Ayaan Hersi',
  phone: '+252612345678',
  email: 'ayaan@example.com',
  subject: 'Warranty question',
  message: 'Is the official warranty valid in Kenya?',
};

describe('submitContact', () => {
  beforeEach(async () => {
    await truncateAll();
    resetMemoryKv();
    vi.clearAllMocks();
    botState.fakeBot = false;
  });

  it('emails SUPPORT_EMAIL with the sender details and returns ok', async () => {
    const res = await submitContact(valid);
    expect(res.ok).toBe(true);
    expect(sendPlainEmailMock).toHaveBeenCalledOnce();
    const [to, subject, body, replyTo] = sendPlainEmailMock.mock.calls[0]!;
    expect(to).toBe(process.env.SUPPORT_EMAIL);
    expect(subject).toBe('[Contact] Warranty question');
    expect(body).toContain('Ayaan Hersi');
    expect(body).toContain('+252612345678');
    expect(body).toContain('Is the official warranty valid in Kenya?');
    expect(replyTo).toBe('ayaan@example.com');
  });

  it('omits reply-to when no email was given', async () => {
    await submitContact({ ...valid, email: undefined });
    expect(sendPlainEmailMock.mock.calls[0]?.[3]).toBeUndefined();
  });

  it('rejects a request the BotID check flags and sends nothing', async () => {
    botState.fakeBot = true;
    const res = await submitContact(valid);
    expect(res).toMatchObject({ ok: false, error: { code: 'BOT_CHECK_FAILED' } });
    expect(sendPlainEmailMock).not.toHaveBeenCalled();
  });

  it('returns VALIDATION_ERROR with field errors for a short message', async () => {
    const res = await submitContact({ ...valid, message: 'hi' });
    expect(res).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(!res.ok && res.error.fieldErrors?.message).toBeTruthy();
  });

  it('rate limits after 5 submissions from one ip', async () => {
    // The plan's own `subject: \`s${i}\`` fixture is only 2 characters, which fails this very
    // schema's own `min(3)` rule — padded to 3+ chars so the loop actually exercises the limiter.
    for (let i = 0; i < 5; i += 1) {
      expect((await submitContact({ ...valid, subject: `sub${i}` })).ok).toBe(true);
    }
    const res = await submitContact({ ...valid, subject: 'sub6' });
    expect(res).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
    expect(sendPlainEmailMock).toHaveBeenCalledTimes(5);
  });
});
