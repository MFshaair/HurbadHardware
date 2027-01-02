import { describe, it, expect, vi, beforeEach } from 'vitest';

const { reconcilePending, expireReservations, refreshRates, expirePoints, recomputeFbt } = vi.hoisted(() => ({
  reconcilePending: vi.fn().mockResolvedValue({ checked: 3, converged: 1 }),
  expireReservations: vi.fn().mockResolvedValue({ expired: 4 }),
  refreshRates: vi.fn().mockResolvedValue({ updated: ['KES'], skipped: ['SOS'] }),
  expirePoints: vi.fn().mockResolvedValue({ users: 2, points: 500 }),
  recomputeFbt: vi.fn().mockResolvedValue({ pairs: 6 }),
}));

vi.mock('@/features/payments', () => ({ reconcilePending }));
vi.mock('@/features/inventory', () => ({ expireReservations }));
vi.mock('@/features/currency', () => ({ refreshRates }));
vi.mock('@/features/loyalty', () => ({ expirePoints }));
vi.mock('@/features/catalog/fbt', () => ({ recomputeFbt }));

import { paymentsReconcileHandler, CRON_SCHEDULES } from '@/lib/inngest/functions/payments-reconcile';
import { inventoryExpireReservationsHandler } from '@/lib/inngest/functions/inventory-expire-reservations';
import { currencyRefreshRatesHandler } from '@/lib/inngest/functions/currency-refresh-rates';
import { loyaltyExpireHandler } from '@/lib/inngest/functions/loyalty-expire';
import { catalogFbtRefreshHandler } from '@/lib/inngest/functions/catalog-fbt-refresh';
import { makeStep } from '../../../fakes/fake-inngest-step';

describe('cron handlers', () => {
  beforeEach(() => {
    [reconcilePending, expireReservations, refreshRates, expirePoints, recomputeFbt].forEach((m) =>
      m.mockClear(),
    );
  });

  it('uses the schedules from 02-architecture §11', () => {
    expect(CRON_SCHEDULES).toEqual({
      'payments/reconcile': '*/10 * * * *',
      'inventory/expire-reservations': '*/5 * * * *',
      'cart/abandonment': '0 * * * *',
      'currency/refresh-rates': '0 3 * * *',
      'users/scrub-deleted': '0 4 * * *',
      'loyalty/expire': '15 4 * * *',
      'catalog/fbt-refresh': '30 3 * * *',
    });
  });

  it('payments/reconcile runs the service in one step', async () => {
    const step = makeStep();
    expect(await paymentsReconcileHandler({ step })).toEqual({ checked: 3, converged: 1 });
    expect(step.ran('reconcile')).toBe(true);
  });

  it('inventory/expire-reservations runs the service in one step', async () => {
    const step = makeStep();
    expect(await inventoryExpireReservationsHandler({ step })).toEqual({ expired: 4 });
    expect(step.ran('expire')).toBe(true);
  });

  it('currency/refresh-rates runs the service in one step', async () => {
    const step = makeStep();
    expect(await currencyRefreshRatesHandler({ step })).toEqual({ updated: ['KES'], skipped: ['SOS'] });
    expect(step.ran('refresh')).toBe(true);
  });

  it('loyalty/expire runs the service in one step', async () => {
    const step = makeStep();
    expect(await loyaltyExpireHandler({ step })).toEqual({ users: 2, points: 500 });
    expect(step.ran('expire-points')).toBe(true);
  });

  it('catalog/fbt-refresh runs the service in one step', async () => {
    const step = makeStep();
    expect(await catalogFbtRefreshHandler({ step })).toEqual({ pairs: 6 });
    expect(step.ran('recompute')).toBe(true);
  });
});
