import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff } from '../admin-ctx';
import { createOrder } from '../../fixtures/factories';
import { getAdminOrder } from '@/features/orders/admin-detail-query';

describe('getAdminOrder', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('returns the aggregate and only the transitions this actor may make', async () => {
    const { staff, manager } = await seedStaff();
    const order = await createOrder({ status: 'CONFIRMED', fulfilmentType: 'DELIVERY' });

    const asStaff = await getAdminOrder(order.id, { userId: staff.id, role: 'STAFF' });
    expect(asStaff).not.toBeNull();
    expect(asStaff?.orderNumber).toBe(order.orderNumber);
    expect(asStaff?.statusHistory.length).toBeGreaterThan(0);
    // SHIPPED needs a shipment, REFUNDED is manager-only
    expect(asStaff?.allowedTransitions).toEqual(['PROCESSING', 'CANCELLED']);

    const asManager = await getAdminOrder(order.id, { userId: manager.id, role: 'MANAGER' });
    expect(asManager?.allowedTransitions).toContain('REFUNDED');
  });

  it('returns null for an unknown order', async () => {
    const { staff } = await seedStaff();
    expect(await getAdminOrder('nope', { userId: staff.id, role: 'STAFF' })).toBeNull();
  });
});
