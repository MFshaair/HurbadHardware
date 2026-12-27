import { describe, expect, it } from 'vitest';
import type { PaymentMethodConfig } from '@prisma/client';
import { isMethodAvailable, resolveChargeCurrency } from '@/features/payments/availability';

const cfg = (o: Partial<PaymentMethodConfig>): PaymentMethodConfig => ({
  method: 'CARD',
  provider: 'STRIPE',
  enabled: true,
  countries: ['SO', 'KE', 'ET', 'DJ', 'UG'],
  currencies: ['USD', 'KES', 'UGX', 'ETB'],
  displayNameEn: 'Card',
  displayNameSo: 'Kaadh',
  instructionsEn: null,
  instructionsSo: null,
  position: 5,
  minUsdCents: null,
  maxUsdCents: null,
  ...o,
});

describe('resolveChargeCurrency (05 §2)', () => {
  it('CARD keeps the display currency when Stripe supports it, else USD', () => {
    expect(resolveChargeCurrency({ method: 'CARD', currencies: ['USD', 'KES', 'UGX', 'ETB'] }, 'KES')).toBe(
      'KES',
    );
    expect(resolveChargeCurrency({ method: 'CARD', currencies: ['USD', 'KES', 'UGX', 'ETB'] }, 'SOS')).toBe(
      'USD',
    );
    expect(resolveChargeCurrency({ method: 'CARD', currencies: ['USD', 'KES', 'UGX', 'ETB'] }, 'DJF')).toBe(
      'USD',
    );
  });
  it('every other method charges in its first configured currency', () => {
    expect(resolveChargeCurrency({ method: 'EVC_PLUS', currencies: ['USD'] }, 'SOS')).toBe('USD');
    expect(resolveChargeCurrency({ method: 'MPESA', currencies: ['KES'] }, 'USD')).toBe('KES');
    expect(resolveChargeCurrency({ method: 'TELEBIRR', currencies: ['ETB'] }, 'USD')).toBe('ETB');
    expect(
      resolveChargeCurrency({ method: 'COD', currencies: ['USD', 'SOS', 'KES', 'ETB', 'DJF', 'UGX'] }, 'KES'),
    ).toBe('USD');
  });
});

describe('isMethodAvailable (05 §2)', () => {
  const base = {
    country: 'SO' as const,
    chargeCurrency: 'USD' as const,
    totalUsdCents: 100_000,
    fulfilmentType: 'DELIVERY' as const,
    codEnabled: true,
  };
  it('requires enabled, country match and currency support', () => {
    expect(
      isMethodAvailable({
        ...base,
        config: cfg({ method: 'EVC_PLUS', provider: 'WAAFIPAY', countries: ['SO'], currencies: ['USD'] }),
      }),
    ).toBe(true);
    expect(
      isMethodAvailable({
        ...base,
        config: cfg({ method: 'EVC_PLUS', countries: ['SO'], currencies: ['USD'], enabled: false }),
      }),
    ).toBe(false);
    expect(
      isMethodAvailable({
        ...base,
        country: 'KE',
        config: cfg({ method: 'EVC_PLUS', countries: ['SO'], currencies: ['USD'] }),
      }),
    ).toBe(false);
    expect(
      isMethodAvailable({
        ...base,
        chargeCurrency: 'SOS',
        config: cfg({ method: 'EVC_PLUS', countries: ['SO'], currencies: ['USD'] }),
      }),
    ).toBe(false);
  });
  it('COD needs a COD-enabled zone or a pickup order', () => {
    const cod = cfg({ method: 'COD', provider: 'INTERNAL', currencies: ['USD'] });
    expect(isMethodAvailable({ ...base, config: cod, codEnabled: true })).toBe(true);
    expect(isMethodAvailable({ ...base, config: cod, codEnabled: false })).toBe(false);
    expect(isMethodAvailable({ ...base, config: cod, codEnabled: false, fulfilmentType: 'PICKUP' })).toBe(
      true,
    );
  });
  it('honours min and max amount in USD cents', () => {
    const c = cfg({ minUsdCents: 50_000, maxUsdCents: 200_000 });
    expect(isMethodAvailable({ ...base, config: c, totalUsdCents: 49_999 })).toBe(false);
    expect(isMethodAvailable({ ...base, config: c, totalUsdCents: 50_000 })).toBe(true);
    expect(isMethodAvailable({ ...base, config: c, totalUsdCents: 200_001 })).toBe(false);
  });
});
