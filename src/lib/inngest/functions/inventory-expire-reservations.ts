import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { expireReservations } from '@/features/inventory';
import { CRON_SCHEDULES } from './payments-reconcile';

export async function inventoryExpireReservationsHandler({ step }: { step: StepLike }) {
  return step.run('expire', () => expireReservations());
}

export const inventoryExpireReservations = inngest.createFunction(
  { id: 'inventory/expire-reservations', retries: 2, concurrency: { limit: 1 } },
  { cron: CRON_SCHEDULES['inventory/expire-reservations'] },
  inventoryExpireReservationsHandler,
);
