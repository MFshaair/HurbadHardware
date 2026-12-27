import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { scrubDeletedUsers } from '@/features/users';
import { CRON_SCHEDULES } from './payments-reconcile';

export async function usersScrubDeletedHandler({ step }: { step: StepLike }) {
  return step.run('scrub', () => scrubDeletedUsers());
}

export const usersScrubDeleted = inngest.createFunction(
  { id: 'users/scrub-deleted', retries: 2, concurrency: { limit: 1 } },
  { cron: CRON_SCHEDULES['users/scrub-deleted'] },
  usersScrubDeletedHandler,
);
