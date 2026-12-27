import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { refreshRates } from '@/features/currency';
import { CRON_SCHEDULES } from './payments-reconcile';

export async function currencyRefreshRatesHandler({ step }: { step: StepLike }) {
  return step.run('refresh', () => refreshRates());
}

/** Runs nightly and on demand: admin "Refresh rates now" emits `currency/refresh-requested`. */
export const currencyRefreshRates = inngest.createFunction(
  { id: 'currency/refresh-rates', retries: 3, concurrency: { limit: 1 } },
  [{ cron: CRON_SCHEDULES['currency/refresh-rates'] }, { event: 'currency/refresh-requested' }],
  currencyRefreshRatesHandler,
);
