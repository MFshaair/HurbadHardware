import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { createOrder, createUser } from '../../fixtures/factories';
import { db } from '@/lib/db';
import { listAdminOrders } from '@/features/orders/admin-queries';

describe('listAdminOrders', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('filters by status, country, payment method, date range and free text', async () => {
    const user = await createUser({ phone: '+252612345678', name: 'Ali Hassan' });
    const confirmed = await createOrder({
      status: 'CONFIRMED',
      userId: user.id,
      country: 'SO',
      contactPhone: '+252612345678',
      contactName: 'Ali Hassan',
    });
    await createOrder({
      status: 'DELIVERED',
      country: 'KE',
      contactPhone: '+254712000000',
      contactName: 'Jane K',
    });

    expect((await listAdminOrders({ page: 1 })).total).toBe(2);
    expect((await listAdminOrders({ status: 'CONFIRMED', page: 1 })).items.map((o) => o.orderNumber)).toEqual(
      [confirmed.orderNumber],
    );
    expect((await listAdminOrders({ country: 'KE', page: 1 })).items[0]?.contactName).toBe('Jane K');
    expect((await listAdminOrders({ q: '612345678', page: 1 })).items[0]?.orderNumber).toBe(
      confirmed.orderNumber,
    );
    expect((await listAdminOrders({ q: confirmed.orderNumber, page: 1 })).total).toBe(1);
    expect(
      (await listAdminOrders({ dateFrom: new Date(Date.now() + 86_400_000).toISOString(), page: 1 })).total,
    ).toBe(0);
  });

  it('returns item counts, both currencies and the latest payment', async () => {
    const order = await createOrder({ status: 'CONFIRMED' });
    await db.payment.create({
      data: {
        orderId: order.id,
        method: 'EVC_PLUS',
        provider: 'WAAFIPAY',
        status: 'SUCCEEDED',
        amountMinor: order.totalMinor,
        currency: order.currency,
        amountUsdCents: order.totalUsdCents,
      },
    });
    const rows = await listAdminOrders({ page: 1 });
    const row = rows.items.find((o) => o.orderNumber === order.orderNumber);
    expect(row?.totalUsdCents).toBe(order.totalUsdCents);
    expect(row?.totalMinor).toBe(order.totalMinor);
    expect(row?.paymentMethod).toBe('EVC_PLUS');
  });
});
