import { inngest } from '../client';
import type { StepLike } from '../step-like';
import type { NotificationRequestedData } from '../events';
import { dispatch } from '@/features/notifications/service';

export async function notifyDispatchHandler({
  event,
  step,
}: {
  event: { data: NotificationRequestedData };
  step: StepLike;
}) {
  return step.run('dispatch', () => dispatch(event.data));
}

export const notifyDispatch = inngest.createFunction(
  { id: 'notify/dispatch', retries: 3, concurrency: { limit: 20 } },
  { event: 'notification/requested' },
  notifyDispatchHandler,
);
