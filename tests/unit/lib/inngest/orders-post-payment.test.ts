import { describe, it, expect, vi, beforeEach } from 'vitest';

const { commitReservations, requestNotification, findOrder, txFake, dbTransaction } = vi.hoisted(() => {
  const txFake = {};
  return {
    commitReservations: vi.fn().mockResolvedValue(undefined),
    requestNotification: vi.fn().mockResolvedValue(undefined),
    findOrder: vi.fn(),
    txFake,
    dbTransaction: vi.fn((cb: (tx: unknown) => unknown) => cb(txFake)),
  };
});

vi.mock('@/features/inventory', () => ({ commitReservations }));
vi.mock('@/features/notifications', () => ({ requestNotification }));
vi.mock('@/lib/db', () => ({ db: { order: { findUnique: findOrder }, $transaction: dbTransaction } }));
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_APP_URL: 'https://hurbad.example' } }));

import { ordersPostPaymentHandler } from '@/lib/inngest/functions/orders-post-payment';
import { makeStep } from '../../../fakes/fake-inngest-step';

const order = {
  id: 'o1',
  orderNumber: 'HH-260910-ABCDE',
  status: 'CONFIRMED',
  locale: 'en',
  userId: 'u1',
  contactName: 'Cabdi',
  totalUsdCents: 129_900,
  currency: 'USD',
  totalMinor: 129_900,
  warehouseId: 'w1',
};

describe('orders/post-payment handler', () => {
  beforeEach(() => {
    commitReservations.mockClear();
    requestNotification.mockClear();
    findOrder.mockReset();
    dbTransaction.mockClear();
  });

  it('commits reservations and requests ORDER_CONFIRMED once', async () => {
    findOrder.mockResolvedValue(order);
    const step = makeStep();
    await ordersPostPaymentHandler({
      event: { data: { orderId: 'o1', orderNumber: 'HH-260910-ABCDE' } },
      step,
    });
    expect(step.ran('commit-reservations')).toBe(true);
    expect(commitReservations).toHaveBeenCalledWith(
      txFake,
      { id: 'o1', orderNumber: 'HH-260910-ABCDE', warehouseId: 'w1' },
      null,
    );
    expect(requestNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        templateKey: 'ORDER_CONFIRMED',
        dedupeKey: 'ORDER_CONFIRMED:o1',
        orderId: 'o1',
      }),
    );
  });

  it('does nothing for an order still awaiting payment', async () => {
    findOrder.mockResolvedValue({ ...order, status: 'PENDING_PAYMENT' });
    const step = makeStep();
    const out = await ordersPostPaymentHandler({
      event: { data: { orderId: 'o1', orderNumber: 'x' } },
      step,
    });
    expect(out).toEqual({ skipped: 'NOT_PAID' });
    expect(commitReservations).not.toHaveBeenCalled();
    expect(requestNotification).not.toHaveBeenCalled();
  });

  it('does nothing for a missing order', async () => {
    findOrder.mockResolvedValue(null);
    expect(
      await ordersPostPaymentHandler({
        event: { data: { orderId: 'gone', orderNumber: 'x' } },
        step: makeStep(),
      }),
    ).toEqual({ skipped: 'NOT_FOUND' });
  });
});
