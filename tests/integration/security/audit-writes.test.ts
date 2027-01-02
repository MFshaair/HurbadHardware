// 11-security.md §11 checklist: "Admin actions audited." A static check alone (Task 9's
// check-audit.ts) can be satisfied by a misconfigured `audit` that sets the right shape but never
// writes — this verifies the real AuditLog row.
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { callAs, seedStaff } from '../admin-ctx';
import { createOrder } from '../../fixtures/factories';

describe('admin mutations write AuditLog rows (11 §11)', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('a status transition records actor, entity and { from, to, note }', async () => {
    const { staff } = await seedStaff();
    const order = await createOrder({ status: 'CONFIRMED' });
    const { adminTransitionOrder } = await import('@/features/orders/admin-actions');

    const res = await callAs('STAFF', adminTransitionOrder, {
      orderId: order.id,
      to: 'PROCESSING',
      note: 'picked',
    });
    expect(res.ok).toBe(true);

    const row = await db.auditLog.findFirstOrThrow({
      where: { entityType: 'Order', entityId: order.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(row.action).toBe('STATUS_CHANGE');
    expect(row.actorId).toBe(staff.id);
    expect(row.before).toMatchObject({ status: 'CONFIRMED' });
    expect(row.after).toMatchObject({ from: 'CONFIRMED', to: 'PROCESSING', note: 'picked' });
  });

  it('a failed action writes no audit row', async () => {
    const order = await createOrder({ status: 'DELIVERED' });
    const { adminTransitionOrder } = await import('@/features/orders/admin-actions');
    const res = await callAs('STAFF', adminTransitionOrder, { orderId: order.id, to: 'PENDING_PAYMENT' });
    expect(res.ok).toBe(false);
    expect(await db.auditLog.count({ where: { entityId: order.id } })).toBe(0);
  });
});
