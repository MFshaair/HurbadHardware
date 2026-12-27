import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildStkPassword,
  darajaProvider,
  darajaTimestamp,
  isAllowedDarajaIp,
  parseDarajaCallback,
} from '@/features/payments/providers/daraja';

const fixture = (name: string) => readFileSync(`tests/fixtures/webhooks/${name}.json`, 'utf8');
const post = (body: string, headers: Record<string, string> = {}) =>
  new Request('http://localhost/api/webhooks/mpesa', {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json', ...headers },
  });

describe('daraja helpers (05 §5.2)', () => {
  it('formats the timestamp as yyyyMMddHHmmss in UTC', () => {
    expect(darajaTimestamp(new Date('2026-09-10T10:15:30Z'))).toBe('20260910101530');
  });
  it('builds the STK password as base64(shortcode + passkey + timestamp)', () => {
    expect(buildStkPassword('174379', 'PASSKEY', '20260910101530')).toBe(
      Buffer.from('174379PASSKEY20260910101530').toString('base64'),
    );
  });
  it('checks the first hop of x-forwarded-for against the allowlist', () => {
    expect(isAllowedDarajaIp('196.201.214.200, 10.0.0.1', '196.201.214.200,196.201.214.206')).toBe(true);
    expect(isAllowedDarajaIp('9.9.9.9, 196.201.214.200', '196.201.214.200')).toBe(false);
    expect(isAllowedDarajaIp(null, '196.201.214.200')).toBe(false);
    expect(isAllowedDarajaIp('9.9.9.9', '')).toBe(true); // empty allowlist = fake mode
  });
});

describe('parseDarajaCallback', () => {
  it('maps ResultCode 0 to SUCCEEDED with KES minor units and the receipt number', () => {
    const v = parseDarajaCallback(JSON.parse(fixture('daraja-success')) as unknown);
    expect(v).toMatchObject({
      ok: true,
      providerEventId: 'ws_CO_191220191020363925:0',
      type: 'stkCallback',
      providerRef: 'ws_CO_191220191020363925',
      status: 'SUCCEEDED',
      amountMinor: 1_290_000,
      currency: 'KES',
      receiptNumber: 'QGH7XKS9PL',
    });
  });
  it('maps ResultCode 1032 to CANCELLED and any other non-zero code to FAILED', () => {
    expect(parseDarajaCallback(JSON.parse(fixture('daraja-cancelled')) as unknown)).toMatchObject({
      ok: true,
      status: 'CANCELLED',
      providerEventId: 'ws_CO_191220191020363926:1032',
      failureCode: '1032',
      failureMessage: 'Request cancelled by user',
    });
    const other = parseDarajaCallback({
      Body: {
        stkCallback: {
          MerchantRequestID: 'm',
          CheckoutRequestID: 'c',
          ResultCode: 2001,
          ResultDesc: 'Wrong PIN',
        },
      },
    });
    expect(other).toMatchObject({ status: 'FAILED', failureCode: '2001' });
  });
  it('accepts the tampered fixture structurally but reports the altered amount, so the service can reject it', () => {
    expect(parseDarajaCallback(JSON.parse(fixture('daraja-tampered')) as unknown)).toMatchObject({
      ok: true,
      status: 'SUCCEEDED',
      amountMinor: 100,
    });
  });
  it('rejects a payload that is not an STK callback', () => {
    expect(parseDarajaCallback({ hello: 'world' })).toMatchObject({ ok: false });
  });
  it('gives the duplicate fixture the same providerEventId as the original', () => {
    expect(parseDarajaCallback(JSON.parse(fixture('daraja-duplicate')) as unknown).providerEventId).toBe(
      parseDarajaCallback(JSON.parse(fixture('daraja-success')) as unknown).providerEventId,
    );
  });
});

describe('darajaProvider.verifyWebhook', () => {
  it('rejects a request from an IP outside the allowlist without parsing the body', async () => {
    process.env.MPESA_ALLOWED_IPS = '196.201.214.200';
    const res = await darajaProvider.verifyWebhook(
      post(fixture('daraja-success'), { 'x-forwarded-for': '1.2.3.4' }),
    );
    expect(res.ok).toBe(false);
    expect(res.type).toBe('ip-rejected');
  });
  it('accepts a request from an allowlisted IP', async () => {
    process.env.MPESA_ALLOWED_IPS = '196.201.214.200';
    const res = await darajaProvider.verifyWebhook(
      post(fixture('daraja-success'), { 'x-forwarded-for': '196.201.214.200' }),
    );
    expect(res.ok).toBe(true);
    expect(res.providerRef).toBe('ws_CO_191220191020363925');
  });
  it('declares DARAJA/MPESA and reports refunds as unsupported', async () => {
    expect(darajaProvider.name).toBe('DARAJA');
    expect(darajaProvider.methods).toEqual(['MPESA']);
    expect(
      await darajaProvider.refund!({
        paymentId: 'p',
        providerRef: 'r',
        amountMinor: 1,
        currency: 'KES',
        reason: 'x',
        refundId: 'rf',
      }),
    ).toEqual({
      status: 'UNSUPPORTED',
      message: 'M-Pesa STK payments are reversed manually (B2C is not enabled)',
    });
  });
});
