import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createUser } from '../../fixtures/factories';
import { resetFakeMessages, fakeMessages } from '../../fakes/fake-channel';
import { ordersDeliveredHandler } from '@/lib/inngest/functions/orders-delivered';
import { makeStep } from '../../fakes/fake-inngest-step';
import { dispatch } from '@/features/notifications';

describe('orders/delivered end to end against the DB', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakeMessages();
  });

  it('credits points and produces a REVIEW_REQUEST that dispatch can send', async () => {
    const user = await createUser({ phone: '+252612345678', whatsappOptIn: true, locale: 'so' });
    const order = await createOrder({ status: 'DELIVERED', userId: user.id, totalUsdCents: 129_900 });
    const out = await ordersDeliveredHandler({
      event: { data: { orderId: order.id, orderNumber: order.orderNumber } },
      step: makeStep(),
    });
    expect(out.pointsEarned).toBe(1299);
    expect(await db.loyaltyTransaction.count({ where: { orderId: order.id, type: 'EARN' } })).toBe(1);

    await dispatch({
      templateKey: 'REVIEW_REQUEST',
      userId: user.id,
      orderId: order.id,
      locale: 'so',
      vars: { orderNumber: order.orderNumber, reviewUrl: 'https://hurbad.example/so/p/x#write-review' },
      dedupeKey: `REVIEW_REQUEST:${order.id}`,
    });
    expect(fakeMessages()[0]).toMatchObject({ templateKey: 'REVIEW_REQUEST', channel: 'WHATSAPP' });
  });
});
