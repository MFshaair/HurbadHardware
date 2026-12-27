import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { runCartAbandonment } from '@/features/cart/abandonment';
import { CRON_SCHEDULES } from './payments-reconcile';

export async function cartAbandonmentHandler({ step }: { step: StepLike }) {
  return step.run('sweep', () => runCartAbandonment());
}

export const cartAbandonment = inngest.createFunction(
  { id: 'cart/abandonment', retries: 2, concurrency: { limit: 1 } },
  { cron: CRON_SCHEDULES['cart/abandonment'] },
  cartAbandonmentHandler,
);
