import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';

// Next's data cache requires a running server; exercise database writes directly in Vitest.
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => undefined }));
import { db } from '@/lib/db';
import { refreshRates } from '@/features/currency/service';
import { FakeRateSource } from '@tests/fakes/fake-rate-source';

describe('refreshRates', () => {
  afterAll(async () => {
    const { seedReference } = await import('../../../prisma/seed/index');
    await seedReference();
  });

  beforeEach(async () => {
    await db.exchangeRate.update({
      where: { currency: 'KES' },
      data: { isOverridden: false, source: 'seed', rate: '129' },
    });
    await db.exchangeRate.update({
      where: { currency: 'UGX' },
      data: { isOverridden: true, source: 'manual', rate: '3650' },
    });
  });

  it('upserts non-overridden rows with the 3% buffer and skips overridden rows', async () => {
    const src = new FakeRateSource({ SOS: 571, KES: 130, ETB: 145, DJF: 178, UGX: 3800 });
    const res = await refreshRates(src, new Date('2026-09-10T03:00:00Z'));
    expect(res.updated.sort()).toEqual(['DJF', 'ETB', 'KES', 'SOS']);
    expect(res.skipped).toEqual(['UGX']);
    const kes = await db.exchangeRate.findUniqueOrThrow({ where: { currency: 'KES' } });
    expect(kes.rate.toString()).toBe('133.9');
    expect(kes.source).toBe('openexchangerates');
    expect(kes.fetchedAt.toISOString()).toBe('2026-09-10T03:00:00.000Z');
    const ugx = await db.exchangeRate.findUniqueOrThrow({ where: { currency: 'UGX' } });
    expect(ugx.rate.toString()).toBe('3650');
  });

  it('never touches USD', async () => {
    await refreshRates(new FakeRateSource({ SOS: 571, KES: 130, ETB: 145, DJF: 178, UGX: 3800 }));
    const usd = await db.exchangeRate.findUniqueOrThrow({ where: { currency: 'USD' } });
    expect(usd.rate.toString()).toBe('1');
  });
});
