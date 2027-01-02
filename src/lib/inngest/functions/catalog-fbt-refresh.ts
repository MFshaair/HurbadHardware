import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { recomputeFbt } from '@/features/catalog/fbt';
import { CRON_SCHEDULES } from './payments-reconcile';

export async function catalogFbtRefreshHandler({ step }: { step: StepLike }) {
  return step.run('recompute', () => recomputeFbt());
}

export const catalogFbtRefresh = inngest.createFunction(
  { id: 'catalog/fbt-refresh', retries: 2 },
  { cron: CRON_SCHEDULES['catalog/fbt-refresh'] },
  catalogFbtRefreshHandler,
);
