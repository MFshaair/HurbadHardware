import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { getRateSource } from '@/lib/providers';
import { CURRENCY_CODES, type CurrencyCode } from '@/lib/money';
import type { RateSource } from './ports';

export const RATES_CACHE_TAG = 'rates';
export const FX_BUFFER_BPS = 300;
export const REFRESHABLE: readonly CurrencyCode[] = ['SOS', 'KES', 'ETB', 'DJF', 'UGX'];

/** rate × (1 + FX_BUFFER_BPS/10000) using BigInt fixed-point (8 dp); returned as a decimal string. */
export function applyBuffer(rate: number): string {
  const scaled = BigInt(Math.round(rate * 1e8));
  const buffered = (scaled * BigInt(10_000 + FX_BUFFER_BPS)) / 10_000n;
  const s = buffered.toString().padStart(9, '0');
  return `${s.slice(0, -8)}.${s.slice(-8)}`;
}

/** 1 USD = rate × currency, as a decimal string (the column is Decimal(18,8)). */
export type RateTable = Record<CurrencyCode, string>;

/** Decimal(18,8) stringifies as "129.00000000"; trim to the shortest exact form. */
function normaliseRate(value: string): string {
  return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
}

async function loadRates(): Promise<RateTable> {
  const rows = await db.exchangeRate.findMany({ select: { currency: true, rate: true } });
  const table = Object.fromEntries(CURRENCY_CODES.map((c) => [c, '1'])) as RateTable;
  for (const row of rows) table[row.currency] = normaliseRate(row.rate.toString());
  table.USD = '1';
  return table;
}

const loadRatesCached = unstable_cache(loadRates, ['exchange-rates'], {
  revalidate: 600,
  tags: [RATES_CACHE_TAG],
});

/** Request-scoped memo over the 10-minute data cache (07 §3). */
export const getRates = cache(loadRatesCached);

export async function getRate(currency: CurrencyCode): Promise<string> {
  if (currency === 'USD') return '1';
  return (await getRates())[currency];
}

export async function refreshRates(
  source: RateSource = getRateSource(),
  now: Date = new Date(),
): Promise<{ updated: CurrencyCode[]; skipped: CurrencyCode[] }> {
  const fetched = await source.fetchUsdRates([...REFRESHABLE]);
  const existing = await db.exchangeRate.findMany({ where: { currency: { in: [...REFRESHABLE] } } });
  const overridden = new Set(existing.filter((r) => r.isOverridden).map((r) => r.currency));
  const updated: CurrencyCode[] = [];
  const skipped: CurrencyCode[] = [];
  for (const code of REFRESHABLE) {
    if (overridden.has(code)) {
      skipped.push(code);
      continue;
    }
    const rate = applyBuffer(fetched[code]);
    await db.exchangeRate.upsert({
      where: { currency: code },
      create: { currency: code, rate, source: 'openexchangerates', isOverridden: false, fetchedAt: now },
      update: { rate, source: 'openexchangerates', fetchedAt: now },
    });
    updated.push(code);
  }
  logger.info('exchange rates refreshed', { updated, skipped });
  return { updated, skipped };
}
