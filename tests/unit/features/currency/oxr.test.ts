import { describe, it, expect, vi, afterEach } from 'vitest';
import { OxrRateSource } from '@/features/currency/providers/oxr';

describe('OxrRateSource', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('calls latest.json with app_id and symbols and maps rates (USD = 1)', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            base: 'USD',
            rates: { SOS: 571.2, KES: 129.4, ETB: 145.1, DJF: 177.7, UGX: 3701 },
          }),
          {
            status: 200,
          },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const rates = await new OxrRateSource('APPID').fetchUsdRates(['SOS', 'KES', 'ETB', 'DJF', 'UGX']);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://openexchangerates.org/api/latest.json?app_id=APPID&symbols=SOS,KES,ETB,DJF,UGX',
      expect.objectContaining({ cache: 'no-store' }),
    );
    expect(rates.KES).toBe(129.4);
    expect(rates.USD).toBe(1);
  });

  it('throws on non-200 responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 401 })),
    );
    await expect(new OxrRateSource('APPID').fetchUsdRates(['KES'])).rejects.toThrow(/OXR 401/);
  });

  it('throws when a requested symbol is missing or invalid', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ base: 'USD', rates: { KES: 129 } }), { status: 200 })),
    );
    await expect(new OxrRateSource('APPID').fetchUsdRates(['KES', 'UGX'])).rejects.toThrow(
      /missing rate for UGX/,
    );
  });
});
