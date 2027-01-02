// 11-security.md §11 checklist: "Auth brute force: OTP limits verified by test."
//
// BotID coverage for requestOtpAction (the action wrapper) already exists in
// tests/integration/security/botid-wiring.test.ts, which documents the real mechanism (Vercel
// BotID via verifyHuman(ctx), no client token at all — not the Cloudflare Turnstile this phase's
// plan text assumes). This file tests the OTP service functions (requestOtp/verifyOtp) directly,
// the same established pattern as tests/integration/auth/sign-in.test.ts: they take phone/ip
// explicitly, so no action-context/auth mocking is needed here either.
//
// Upstash's rate limiters and the OTP/cooldown keys in Redis are NOT reset by truncateAll()
// (that only truncates Postgres) and persist for this whole singleFork test process — every test
// below therefore uses its own never-repeated phone and IP (a per-file counter), the same way
// sign-in.test.ts avoids collisions, rather than sharing one phone/IP across test cases.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kv } from '@/lib/redis';
import { otpRedisKey, requestOtp, verifyOtp } from '@/features/auth/otp';
import { fakeMessages, resetFakeMessages } from '@tests/fakes/fake-channel';
import { truncateAll } from '../truncate';

let n = 0;
function freshPhone(): string {
  n += 1;
  return `+25261${String(2340000 + n).padStart(7, '0')}`;
}
function freshIp(): string {
  n += 1;
  return `198.51.100.${(n % 250) + 1}`;
}

async function lastCodeFor(phone: string): Promise<string> {
  const msg = [...fakeMessages()].reverse().find((m) => m.to === phone);
  if (!msg) throw new Error(`no OTP message found for ${phone}`);
  return String(msg.vars.code);
}

describe('OTP brute force (11 §1, §4, §11)', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakeMessages();
  });

  it('accepts the correct code once and deletes the challenge (no replay)', async () => {
    const phone = freshPhone();
    const req = await requestOtp({ phone, channel: 'SMS', locale: 'en', ip: freshIp() });
    expect(req.resendAfterSeconds).toBe(60);

    const code = await lastCodeFor(phone);
    await expect(verifyOtp({ phone, code })).resolves.toMatchObject({ phone });

    expect(await kv.get(otpRedisKey(phone))).toBeNull();
    await expect(verifyOtp({ phone, code })).rejects.toMatchObject({ code: 'OTP_EXPIRED' });
  });

  it('locks after 5 wrong attempts and then rejects even the correct code', async () => {
    const phone = freshPhone();
    await requestOtp({ phone, channel: 'SMS', locale: 'en', ip: freshIp() });
    const code = await lastCodeFor(phone);
    const wrong = code === '000000' ? '111111' : '000000';

    for (let attempt = 1; attempt <= 5; attempt++) {
      await expect(verifyOtp({ phone, code: wrong }), `attempt ${attempt}`).rejects.toMatchObject({
        code: 'OTP_INVALID',
      });
    }
    await expect(verifyOtp({ phone, code: wrong })).rejects.toMatchObject({ code: 'OTP_LOCKED' });
    await expect(verifyOtp({ phone, code })).rejects.toMatchObject({ code: 'OTP_LOCKED' });
  });

  it('rejects a code for an unknown phone as OTP_EXPIRED without revealing anything', async () => {
    await expect(verifyOtp({ phone: freshPhone(), code: '123456' })).rejects.toMatchObject({
      code: 'OTP_EXPIRED',
    });
  });

  it('stores the challenge with a TTL of at most 600 s and expires it', async () => {
    const phone = freshPhone();
    await requestOtp({ phone, channel: 'SMS', locale: 'en', ip: freshIp() });
    const ttl = await kv.ttl(otpRedisKey(phone));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(600);
    await kv.del(otpRedisKey(phone)); // simulate expiry
    await expect(verifyOtp({ phone, code: '123456' })).rejects.toMatchObject({ code: 'OTP_EXPIRED' });
  });

  it('enforces the 60 s resend cooldown', async () => {
    const phone = freshPhone();
    const ip = freshIp();
    await requestOtp({ phone, channel: 'SMS', locale: 'en', ip });
    await expect(requestOtp({ phone, channel: 'SMS', locale: 'en', ip })).rejects.toMatchObject({
      code: 'OTP_RESEND_TOO_SOON',
    });
  });

  it('enforces 3 requests / 10 min per phone', async () => {
    // skipCooldown is the real, already-built test-only escape hatch for exercising the
    // per-phone rate limit without the 60s cooldown getting in the way first (src/features/
    // auth/otp.ts's own doc comment names this exact purpose).
    const phone = freshPhone();
    const results: { ok: boolean; code?: string }[] = [];
    for (let i = 0; i < 5; i++) {
      try {
        await requestOtp({ phone, channel: 'SMS', locale: 'en', ip: freshIp(), skipCooldown: true });
        results.push({ ok: true });
      } catch (e) {
        results.push({ ok: false, code: (e as { code?: string }).code });
      }
    }
    expect(results.filter((r) => r.ok).length).toBe(3);
    expect(results[3]).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
    expect(results[4]).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
  });

  it('enforces 10 requests / hour per IP across different phones', async () => {
    const ip = freshIp();
    const results: { ok: boolean; code?: string }[] = [];
    for (let i = 0; i < 12; i++) {
      try {
        await requestOtp({ phone: freshPhone(), channel: 'SMS', locale: 'en', ip });
        results.push({ ok: true });
      } catch (e) {
        results.push({ ok: false, code: (e as { code?: string }).code });
      }
    }
    expect(results.filter((r) => r.ok).length).toBe(10);
    expect(results[10]).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
  });

  it('never logs or returns the code, and masks the phone (11 §1, §8)', async () => {
    // Spying on logger.info directly would replace its real implementation, bypassing the
    // redaction (src/lib/logger.ts's redact(), keyed on field names like "phone"/"code"/"otp")
    // that lives inside it — spy on the actual output sink instead, so this exercises the real
    // pipeline end to end rather than asserting against a mock that never ran it.
    const phone = freshPhone();
    const lines: string[] = [];
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
      lines.push(String(chunk));
      return true;
    });
    const res = await requestOtp({ phone, channel: 'SMS', locale: 'en', ip: freshIp() });
    spy.mockRestore();
    const code = await lastCodeFor(phone);
    const logged = lines.join('\n');
    expect(JSON.stringify(res)).not.toContain(code);
    expect(logged).not.toContain(code);
    expect(logged).not.toContain(phone);
  });

  it('stores only a salted hash of the code', async () => {
    const phone = freshPhone();
    await requestOtp({ phone, channel: 'SMS', locale: 'en', ip: freshIp() });
    const code = await lastCodeFor(phone);
    const stored = await kv.get<{ hash: string; attempts: number }>(otpRedisKey(phone));
    expect(stored?.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored?.hash).not.toBe(code);
    expect(stored?.attempts).toBe(0);
  });
});
