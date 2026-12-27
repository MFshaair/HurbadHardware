import { describe, expect, it } from 'vitest';
import { codProvider } from '@/features/payments/providers/cod';

const input = {
  paymentId: 'pay_cod',
  orderNumber: 'HH-260910-ABCDE',
  amountMinor: 50_000,
  currency: 'USD' as const,
  customer: { name: 'Cali', phone: '+256701234567' },
  locale: 'en' as const,
  returnUrl: 'https://x',
  description: 'd',
};

describe('codProvider (05 §5.5)', () => {
  it('initiate returns immediate PENDING with our own payment id as the reference', async () => {
    expect(await codProvider.initiate(input, 'COD')).toEqual({
      kind: 'immediate',
      providerRef: 'pay_cod',
      status: 'PENDING',
    });
  });
  it('queryStatus stays PENDING until staff capture', async () => {
    expect(
      await codProvider.queryStatus({ id: 'pay_cod', providerRef: 'pay_cod', providerRequestId: 'pay_cod' }),
    ).toMatchObject({
      status: 'PENDING',
    });
  });
  it('verifyWebhook is never valid and refund is unsupported', async () => {
    expect(
      (await codProvider.verifyWebhook(new Request('http://x', { method: 'POST', body: '{}' }))).ok,
    ).toBe(false);
    expect(
      await codProvider.refund!({
        paymentId: 'p',
        providerRef: 'r',
        amountMinor: 1,
        currency: 'USD',
        reason: 'x',
        refundId: 'rf',
      }),
    ).toEqual({ status: 'UNSUPPORTED', message: 'Cash refunds are handled outside the system' });
  });
  it('declares INTERNAL/COD', () => {
    expect(codProvider.name).toBe('INTERNAL');
    expect(codProvider.methods).toEqual(['COD']);
  });
});
