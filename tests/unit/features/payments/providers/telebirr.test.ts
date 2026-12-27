import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildSignContent,
  parseTelebirrNotify,
  signRsaPss,
  telebirrProvider,
  verifyRsaPss,
} from '@/features/payments/providers/telebirr';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const fixture = (n: string) =>
  JSON.parse(readFileSync(`tests/fixtures/webhooks/${n}.json`, 'utf8')) as Record<string, unknown>;

function signed(name: string) {
  const body = fixture(name);
  const original = fixture('telebirr-notify');
  const { sign: _s, ...unsignedOriginal } = original;
  const content = buildSignContent(unsignedOriginal);
  body.sign = signRsaPss(content, privatePem); // signature always covers the ORIGINAL amount
  return body;
}

describe('buildSignContent (05 §5.3)', () => {
  it('sorts keys ascending, joins key=value with & and drops sign and sign_type', () => {
    expect(buildSignContent({ b: '2', a: '1', sign: 'x', sign_type: 'SHA256WithRSA', c: 3 })).toBe(
      'a=1&b=2&c=3',
    );
  });
  it('flattens biz_content into the same sorted list', () => {
    expect(buildSignContent({ appid: 'A', biz_content: { trade_type: 'Checkout', appid: 'A2' } })).toBe(
      'appid=A&appid=A2&trade_type=Checkout',
    );
  });
  it('skips null, undefined and empty-string values', () => {
    expect(buildSignContent({ a: '1', b: '', c: null, d: undefined })).toBe('a=1');
  });
});

describe('RSA-PSS signing round trip', () => {
  it('verifies its own signature and rejects a changed payload', () => {
    const sig = signRsaPss('a=1&b=2', privatePem);
    expect(verifyRsaPss('a=1&b=2', sig, publicPem)).toBe(true);
    expect(verifyRsaPss('a=1&b=3', sig, publicPem)).toBe(false);
    expect(verifyRsaPss('a=1&b=2', 'not-base64-signature', publicPem)).toBe(false);
  });
});

describe('parseTelebirrNotify', () => {
  it('accepts a correctly signed Completed notification', () => {
    const v = parseTelebirrNotify(signed('telebirr-notify'), publicPem);
    expect(v).toMatchObject({
      ok: true,
      type: 'telebirr.notify',
      providerEventId: 'pay_test_1:Completed',
      paymentId: 'pay_test_1',
      providerRef: 'TB2609100001',
      status: 'SUCCEEDED',
      amountMinor: 129_900,
      currency: 'ETB',
    });
  });
  it('rejects the tampered body — the signature no longer matches the content', () => {
    const body = fixture('telebirr-tampered');
    const { sign: _s, ...unsigned } = fixture('telebirr-notify');
    body.sign = signRsaPss(buildSignContent(unsigned), privatePem);
    const v = parseTelebirrNotify(body, publicPem);
    expect(v.ok).toBe(false);
    expect(v.type).toBe('signature-invalid');
  });
  it('gives the duplicate the same providerEventId', () => {
    expect(parseTelebirrNotify(signed('telebirr-duplicate'), publicPem).providerEventId).toBe(
      parseTelebirrNotify(signed('telebirr-notify'), publicPem).providerEventId,
    );
  });
  it('maps Failed and Cancelled trade statuses', () => {
    for (const [status, expected] of [
      ['Failed', 'FAILED'],
      ['Cancelled', 'CANCELLED'],
      ['Paying', 'PENDING'],
    ] as const) {
      const body: Record<string, unknown> = { ...fixture('telebirr-notify'), trade_status: status };
      const { sign: _s, ...unsigned } = body;
      body.sign = signRsaPss(buildSignContent(unsigned), privatePem);
      expect(parseTelebirrNotify(body, publicPem)).toMatchObject({ ok: true, status: expected });
    }
  });
});

describe('telebirrProvider', () => {
  it('declares TELEBIRR/TELEBIRR', () => {
    expect(telebirrProvider.name).toBe('TELEBIRR');
    expect(telebirrProvider.methods).toEqual(['TELEBIRR']);
  });
});
