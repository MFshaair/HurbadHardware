import type { CurrencyCode } from '@/lib/money';

export interface RateSource {
  /** 1 USD = n units of each requested currency. Must include every requested code; USD is always 1. */
  fetchUsdRates(codes: CurrencyCode[]): Promise<Record<CurrencyCode, number>>;
}
