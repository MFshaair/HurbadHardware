import type { CurrencyCode } from '@/lib/money';
import type { RateSource } from '@/features/currency/ports';

export type FakeRates = Record<Exclude<CurrencyCode, 'USD'>, number>;
export const FAKE_RATES: FakeRates = { SOS: 571, KES: 129, ETB: 145, DJF: 178, UGX: 3700 };

export class FakeRateSource implements RateSource {
  public calls = 0;
  constructor(private readonly rates: FakeRates = FAKE_RATES) {}
  async fetchUsdRates(codes: CurrencyCode[]): Promise<Record<CurrencyCode, number>> {
    this.calls += 1;
    const out = { USD: 1 } as Record<CurrencyCode, number>;
    for (const c of codes) if (c !== 'USD') out[c] = this.rates[c];
    return out;
  }
}
