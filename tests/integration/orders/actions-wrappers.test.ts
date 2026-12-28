import { beforeEach, describe, expect, it, vi } from 'vitest';
import { truncateAll } from '../truncate';
import { createOrder, createUser } from '../../fixtures/factories';

const botState = { fakeBot: false };
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(botState.fakeBot ? { 'x-fake-bot': '1' } : {})),
}));

const CTX = {
  userId: null as string | null,
  role: null as 'CUSTOMER' | 'STAFF' | 'MANAGER' | 'ADMIN' | null,
  amr: [] as string[],
  locale: 'en' as const,
  currency: 'USD' as const,
  country: 'SO' as const,
  cartToken: 'tok_aw',
  ip: '127.0.0.1',
  requestId: 'req-aw',
};
vi.mock('@/lib/action-context', () => ({ resolveRequestContext: async () => CTX }));

import { getOrder, cancelMyOrder, listMyOrders, trackOrderPublic } from '@/features/orders/actions';

describe('orders/actions (the real action wrappers, not the service layer)', () => {
  beforeEach(async () => {
    await truncateAll();
    CTX.userId = null;
    CTX.role = null;
    CTX.cartToken = 'tok_aw';
    botState.fakeBot = false;
  });

  it('getOrder returns the order detail for the matching guest cart token', async () => {
    const order = await createOrder({ status: 'CONFIRMED', cartToken: 'tok_aw' });
    const res = await getOrder({ orderNumber: order.orderNumber });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.orderNumber).toBe(order.orderNumber);
  });

  it('getOrder 404s for a caller with no claim on the order', async () => {
    const order = await createOrder({ status: 'CONFIRMED', cartToken: 'someone-elses-token' });
    const res = await getOrder({ orderNumber: order.orderNumber });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('NOT_FOUND');
  });

  it('cancelMyOrder cancels a cancellable order owned by the caller', async () => {
    const order = await createOrder({ status: 'CONFIRMED', cartToken: 'tok_aw' });
    const res = await cancelMyOrder({ orderNumber: order.orderNumber, reason: 'Changed my mind' });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.status).toBe('CANCELLED');
  });

  it("listMyOrders returns the signed-in user's own orders only", async () => {
    const user = await createUser();
    const other = await createUser();
    await createOrder({ status: 'CONFIRMED', userId: user.id });
    await createOrder({ status: 'CONFIRMED', userId: other.id });
    CTX.userId = user.id;
    CTX.role = 'CUSTOMER';
    const res = await listMyOrders({ page: 1 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.total).toBe(1);
      expect(res.data.items).toHaveLength(1);
    }
  });

  it('trackOrderPublic finds the order for the matching phone and refuses a mismatched one', async () => {
    const order = await createOrder({ status: 'CONFIRMED', contactPhone: '+252612345678' });
    const ok = await trackOrderPublic({ orderNumber: order.orderNumber, phone: '+252612345678' });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.data.orderNumber).toBe(order.orderNumber);

    const wrong = await trackOrderPublic({ orderNumber: order.orderNumber, phone: '+252699999999' });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.error.code).toBe('ORDER_NOT_FOUND');
  });

  it('trackOrderPublic refuses a request the BotID check flags', async () => {
    const order = await createOrder({ status: 'CONFIRMED', contactPhone: '+252612345678' });
    botState.fakeBot = true;
    const res = await trackOrderPublic({ orderNumber: order.orderNumber, phone: '+252612345678' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('BOT_CHECK_FAILED');
  });
});
