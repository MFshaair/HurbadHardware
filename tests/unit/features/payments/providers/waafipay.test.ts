import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';
import {
  buildWaafipayPurchaseBody,
  mapWaafipayInitiate,
  mapWaafipayState,
  waafipayProvider,
} from '@/features/payments/providers/waafipay';

const input = {
  paymentId: 'pay_1',
  orderNumber: 'HH-260910-ABCDE',
  amountMinor: 129_900,
  currency: 'USD' as const,
  payerPhone: '+252612345678',
  customer: { name: 'Cali', phone: '+252612345678' },
  locale: 'en' as const,
  returnUrl: 'https://x/y',
  description: 'Hurbad Hardware order HH-260910-ABCDE',
};

describe('buildWaafipayPurchaseBody (05 §5.1)', () => {
  it('builds API_PURCHASE with MWALLET_ACCOUNT, amount as a 2-decimal string and the phone without +', () => {
    const body = buildWaafipayPurchaseBody(
      input,
      { merchantUid: 'M1', apiUserId: 'U1', apiKey: 'K1' },
      new Date('2026-09-10T10:00:00Z'),
    );
    expect(body).toMatchObject({
      schemaVersion: '1.0',
      requestId: 'pay_1',
      timestamp: '2026-09-10T10:00:00.000Z',
      channelName: 'WEB',
      serviceName: 'API_PURCHASE',
    });
    expect(body.serviceParams).toMatchObject({
      merchantUid: 'M1',
      apiUserId: 'U1',
      apiKey: 'K1',
      paymentMethod: 'MWALLET_ACCOUNT',
      payerInfo: { accountNo: '252612345678' },
    });
    expect(body.serviceParams.transactionInfo).toEqual({
      referenceId: 'HH-260910-ABCDE',
      invoiceId: 'pay_1',
      amount: '1299.00',
      currency: 'USD',
      description: 'Hurbad Hardware order HH-260910-ABCDE',
    });
  });
});

describe('mapWaafipayInitiate', () => {
  it('2001 becomes an immediate success carrying the provider transaction id', () => {
    expect(
      mapWaafipayInitiate(
        { responseCode: '2001', responseMsg: 'RCS_SUCCESS', params: { transactionId: 'TX9' } },
        'pay_1',
      ),
    ).toEqual({ kind: 'immediate', providerRef: 'TX9', status: 'SUCCEEDED' });
  });
  it('5310 becomes a push resolved later by queryStatus', () => {
    expect(mapWaafipayInitiate({ responseCode: '5310', responseMsg: 'pending' }, 'pay_1')).toEqual({
      kind: 'push',
      providerRef: 'pay_1',
      expiresInSeconds: 60,
    });
  });
  it('any other code throws PAYMENT_PROVIDER_REJECTED carrying the provider message', () => {
    const err = ((): unknown => {
      try {
        return mapWaafipayInitiate({ responseCode: '5206', responseMsg: 'Insufficient balance' }, 'pay_1');
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('PAYMENT_PROVIDER_REJECTED');
    expect((err as AppError).message).toBe('Insufficient balance');
  });
});

describe('mapWaafipayState', () => {
  it('maps every documented state', () => {
    expect(mapWaafipayState('APPROVED')).toBe('SUCCEEDED');
    expect(mapWaafipayState('PAID')).toBe('SUCCEEDED');
    expect(mapWaafipayState('PENDING')).toBe('PENDING');
    expect(mapWaafipayState('CANCELLED')).toBe('CANCELLED');
    expect(mapWaafipayState('DECLINED')).toBe('FAILED');
    expect(mapWaafipayState('EXPIRED')).toBe('EXPIRED');
    expect(mapWaafipayState('anything-else')).toBe('UNKNOWN');
  });
});

describe('waafipayProvider', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('declares itself for EVC_PLUS and EDAHAB only', () => {
    expect(waafipayProvider.name).toBe('WAAFIPAY');
    expect(waafipayProvider.methods).toEqual(['EVC_PLUS', 'EDAHAB']);
  });

  it('verifyWebhook is always {ok:false} — WaafiPay has no usable webhook for API_PURCHASE', async () => {
    const res = await waafipayProvider.verifyWebhook(new Request('http://x', { method: 'POST', body: '{}' }));
    expect(res.ok).toBe(false);
    expect(res.type).toBe('unsupported');
  });

  it('a blocking-call timeout degrades to a push rather than an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const e = new Error('aborted');
        e.name = 'AbortError';
        throw e;
      }),
    );
    const res = await waafipayProvider.initiate(input, 'EVC_PLUS');
    expect(res).toEqual({ kind: 'push', providerRef: 'pay_1', expiresInSeconds: 60 });
  });
});
