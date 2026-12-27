import { beforeEach, describe, expect, it } from 'vitest';
import { truncateAll } from '../truncate';
import { createOrder, createUser } from '../../fixtures/factories';
import { getOrderTracking, listMyOrders, maskPhone } from '@/features/orders/queries';

describe('order read models', () => {
  beforeEach(truncateAll);

  it('maskPhone keeps the country prefix and the last three digits', () => {
    expect(maskPhone('+252612345678')).toBe('+2526****678');
  });

  it('listMyOrders returns newest first with a cancel flag and a page total', async () => {
    const user = await createUser();
    const older = await createOrder({
      status: 'DELIVERED',
      userId: user.id,
      createdAt: new Date('2026-01-01'),
    });
    const newer = await createOrder({
      status: 'CONFIRMED',
      userId: user.id,
      createdAt: new Date('2026-02-01'),
    });
    const res = await listMyOrders(user.id, 1);
    expect(res.total).toBe(2);
    expect(res.items.map((o) => o.orderNumber)).toEqual([newer.orderNumber, older.orderNumber]);
    expect(res.items[0]!.canCancel).toBe(true);
    expect(res.items[1]!.canCancel).toBe(false);
    expect(res.items[0]!.total.currency).toBe('USD');
  });

  it('getOrderTracking matches on order number + phone and returns no PII beyond the masked phone', async () => {
    const order = await createOrder({
      status: 'OUT_FOR_DELIVERY',
      userId: null,
      contactPhone: '+252612345678',
      contactName: 'Cabdi',
    });
    const dto = await getOrderTracking(order.orderNumber, '+252612345678');
    expect(dto).toMatchObject({
      orderNumber: order.orderNumber,
      status: 'OUT_FOR_DELIVERY',
      maskedPhone: '+2526****678',
    });
    expect(JSON.stringify(dto)).not.toContain('Cabdi');
    expect(await getOrderTracking(order.orderNumber, '+252700000000')).toBeNull();
    expect(await getOrderTracking('HH-000000-XXXXX', '+252612345678')).toBeNull();
  });
});
