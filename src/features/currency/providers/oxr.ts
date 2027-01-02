import type { CurrencyCode } from '@/lib/money';
import type { RateSource } from '../ports';

const ENDPOINT = 'https://openexchangerates.org/api/latest.json';

export class OxrRateSource implements RateSource {
  constructor(private readonly appId: string) {}

  async fetchUsdRates(codes: CurrencyCode[]): Promise<Record<CurrencyCode, number>> {
    const symbols = codes.filter((c) => c !== 'USD');
    const url = `${ENDPOINT}?app_id=${encodeURIComponent(this.appId)}&symbols=${symbols.join(',')}`;
    // url is built only from the module-level ENDPOINT constant, a server-held app id
    // (encoded), and a closed CurrencyCode enum — never user input.
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) }); // check-ssrf-allow
    if (!res.ok) throw new Error(`OXR ${res.status}: ${await res.text()}`);
    const body = (await res.json()) as { rates?: Record<string, number> };
    const out = { USD: 1 } as Record<CurrencyCode, number>;
    for (const code of symbols) {
      const v = body.rates?.[code];
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0)
        throw new Error(`OXR: missing rate for ${code}`);
      out[code] = v;
    }
    return out;
  }
}
