import { describe, it, expect, vi, beforeEach } from 'vitest';

const { earnForOrder, requestNotification, findOrder } = vi.hoisted(() => ({
  earnForOrder: vi.fn().mockResolvedValue(1299),
  requestNotification: vi.fn().mockResolvedValue(undefined),
  findOrder: vi.fn(),
}));

vi.mock('@/features/loyalty', () => ({ earnForOrder }));
vi.mock('@/features/notifications', () => ({ requestNotification }));
vi.mock('@/lib/db', () => ({ db: { order: { findUnique: findOrder } } }));
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_APP_URL: 'https://hurbad.example' } }));

import { ordersDeliveredHandler } from '@/lib/inngest/functions/orders-delivered';
import { makeStep } from '../../../fakes/fake-inngest-step';

const order = {
  id: 'o1',
  orderNumber: 'HH-260910-ABCDE',
  status: 'DELIVERED',
  locale: 'so',
  userId: 'u1',
  items: [{ productId: 'p1', variant: { product: { slug: 'samsung-galaxy-s25-256gb' } } }],
};

describe('orders/delivered handler', () => {
  beforeEach(() => {
    earnForOrder.mockClear();
    requestNotification.mockClear();
    findOrder.mockReset();
  });

  it('credits loyalty, then sleeps 3 days and requests the review', async () => {
    findOrder.mockResolvedValue(order);
    const step = makeStep();
    const out = await ordersDeliveredHandler({
      event: { data: { orderId: 'o1', orderNumber: 'HH-260910-ABCDE' } },
      step,
    });
    expect(step.ran('earn-loyalty')).toBe(true);
    expect(step.slept()).toEqual(['3d']);
    expect(requestNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        templateKey: 'REVIEW_REQUEST',
        dedupeKey: 'REVIEW_REQUEST:o1',
        vars: {
          orderNumber: 'HH-260910-ABCDE',
          reviewUrl: 'https://hurbad.example/so/p/samsung-galaxy-s25-256gb#write-review',
        },
      }),
    );
    expect(out).toEqual({ pointsEarned: 1299, reviewRequested: true });
  });

  it('skips loyalty and the review request for a guest order', async () => {
    findOrder.mockResolvedValue({ ...order, userId: null });
    const out = await ordersDeliveredHandler({
      event: { data: { orderId: 'o1', orderNumber: 'x' } },
      step: makeStep(),
    });
    expect(earnForOrder).not.toHaveBeenCalled();
    expect(requestNotification).not.toHaveBeenCalled();
    expect(out).toEqual({ pointsEarned: 0, reviewRequested: false });
  });

  it('re-checks status after the sleep and does not ask for a review on a refunded order', async () => {
    findOrder.mockResolvedValueOnce(order).mockResolvedValueOnce({ ...order, status: 'REFUNDED' });
    const out = await ordersDeliveredHandler({
      event: { data: { orderId: 'o1', orderNumber: 'x' } },
      step: makeStep(),
    });
    expect(requestNotification).not.toHaveBeenCalled();
    expect(out).toEqual({ pointsEarned: 1299, reviewRequested: false });
  });
});
