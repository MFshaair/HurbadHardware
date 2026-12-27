import { beforeEach, describe, expect, it } from 'vitest';
import { truncateAll } from '../truncate';
import { AppError } from '@/lib/errors';
import { assertMethodAvailable, listAvailablePaymentMethods } from '@/features/payments/availability';
import { getProvider, getProviderForMethod, providerNameForMethod } from '@/features/payments/registry';
import { FakePaymentProvider } from '../../fakes/fake-payment-provider';

describe('listAvailablePaymentMethods against seeded PaymentMethodConfig', () => {
  beforeEach(truncateAll);

  it('SO delivery in a COD zone offers EVC Plus, eDahab, Card and COD in position order', async () => {
    const rows = await listAvailablePaymentMethods({
      country: 'SO',
      displayCurrency: 'USD',
      totalUsdCents: 100_000,
      fulfilmentType: 'DELIVERY',
      codEnabled: true,
      locale: 'en',
    });
    expect(rows.map((r) => r.method)).toEqual(['EVC_PLUS', 'EDAHAB', 'CARD', 'COD']);
    expect(rows.find((r) => r.method === 'EVC_PLUS')).toMatchObject({
      chargeCurrency: 'USD',
      requiresPayerPhone: true,
      provider: 'WAAFIPAY',
    });
    expect(rows.find((r) => r.method === 'CARD')!.chargeCurrency).toBe('USD');
  });

  it('KE with a KES display currency charges the card in KES and offers M-Pesa', async () => {
    const rows = await listAvailablePaymentMethods({
      country: 'KE',
      displayCurrency: 'KES',
      totalUsdCents: 100_000,
      fulfilmentType: 'DELIVERY',
      codEnabled: false,
      locale: 'en',
    });
    expect(rows.map((r) => r.method)).toEqual(['MPESA', 'CARD']);
    expect(rows.find((r) => r.method === 'MPESA')!.chargeCurrency).toBe('KES');
    expect(rows.find((r) => r.method === 'CARD')!.chargeCurrency).toBe('KES');
  });

  it('uses the Somali display name for locale so', async () => {
    const rows = await listAvailablePaymentMethods({
      country: 'SO',
      displayCurrency: 'USD',
      totalUsdCents: 100_000,
      fulfilmentType: 'DELIVERY',
      codEnabled: true,
      locale: 'so',
    });
    const cod = rows.find((r) => r.method === 'COD')!;
    expect(cod.displayName).not.toBe('');
    expect(cod.chargeCurrency).toBe('USD');
  });

  it('assertMethodAvailable throws PAYMENT_METHOD_UNAVAILABLE for a method not offered in the country', async () => {
    const err = await assertMethodAvailable({
      method: 'MPESA',
      country: 'SO',
      displayCurrency: 'USD',
      totalUsdCents: 100_000,
      fulfilmentType: 'DELIVERY',
      codEnabled: true,
      locale: 'en',
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('PAYMENT_METHOD_UNAVAILABLE');
  });
});

describe('registry in PROVIDER_MODE=fake', () => {
  it('returns the fake provider for every method and provider name', () => {
    for (const m of ['EVC_PLUS', 'EDAHAB', 'MPESA', 'TELEBIRR', 'CARD', 'COD'] as const) {
      expect(getProviderForMethod(m)).toBeInstanceOf(FakePaymentProvider);
    }
    expect(getProvider('DARAJA')).toBeInstanceOf(FakePaymentProvider);
    expect(providerNameForMethod('MPESA')).toBe('DARAJA');
    expect(providerNameForMethod('COD')).toBe('INTERNAL');
    expect(providerNameForMethod('EDAHAB')).toBe('WAAFIPAY');
  });
});
