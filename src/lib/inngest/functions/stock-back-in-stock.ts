import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { notifyBackInStock } from '@/features/stock-alerts';

export async function stockBackInStockHandler({
  event,
  step,
}: {
  event: { data: { variantId: string } };
  step: StepLike;
}) {
  return step.run('notify-subscribers', () => notifyBackInStock(event.data.variantId));
}

export const stockBackInStock = inngest.createFunction(
  { id: 'stock/back-in-stock', retries: 3, concurrency: { limit: 5 } },
  { event: 'inventory/restocked' },
  stockBackInStockHandler,
);
