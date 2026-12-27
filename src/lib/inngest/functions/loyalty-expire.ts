import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { expirePoints } from '@/features/loyalty';
import { CRON_SCHEDULES } from './payments-reconcile';

export async function loyaltyExpireHandler({ step }: { step: StepLike }) {
  return step.run('expire-points', () => expirePoints());
}

export const loyaltyExpire = inngest.createFunction(
  { id: 'loyalty/expire', retries: 2, concurrency: { limit: 1 } },
  { cron: CRON_SCHEDULES['loyalty/expire'] },
  loyaltyExpireHandler,
);
