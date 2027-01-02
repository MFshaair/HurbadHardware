import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { reconcilePending } from '@/features/payments';

/** Single source of truth for the cron expressions in 02-architecture §11. */
export const CRON_SCHEDULES = {
  'payments/reconcile': '*/10 * * * *',
  'inventory/expire-reservations': '*/5 * * * *',
  'cart/abandonment': '0 * * * *',
  'currency/refresh-rates': '0 3 * * *',
  'users/scrub-deleted': '0 4 * * *',
  'loyalty/expire': '15 4 * * *',
  'catalog/fbt-refresh': '30 3 * * *',
} as const;

export async function paymentsReconcileHandler({ step }: { step: StepLike }) {
  return step.run('reconcile', () => reconcilePending());
}

export const paymentsReconcile = inngest.createFunction(
  { id: 'payments/reconcile', retries: 2, concurrency: { limit: 1 } },
  { cron: CRON_SCHEDULES['payments/reconcile'] },
  paymentsReconcileHandler,
);
