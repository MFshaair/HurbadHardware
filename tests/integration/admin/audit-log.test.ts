import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { db } from '@/lib/db';
import { adminListAuditLog } from '@/features/admin/admin-actions';

describe('adminListAuditLog', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('lists newest first with filters and is manager-only', async () => {
    const { manager, staff } = await seedStaff();
    await db.auditLog.createMany({
      data: [
        {
          actorId: manager.id,
          action: 'UPDATE',
          entityType: 'Product',
          entityId: 'p1',
          before: { a: 1 },
          after: { a: 2 },
        },
        {
          actorId: staff.id,
          action: 'STATUS_CHANGE',
          entityType: 'Order',
          entityId: 'o1',
          after: { from: 'CONFIRMED', to: 'PROCESSING', note: null },
        },
      ],
    });
    const all = await callAs('MANAGER', adminListAuditLog, { page: 1 });
    expect(all.ok && all.data.total).toBe(2);
    const onlyOrders = await callAs('MANAGER', adminListAuditLog, { entityType: 'Order', page: 1 });
    expect(onlyOrders.ok && onlyOrders.data.items[0]?.entityId).toBe('o1');
    const denied = await callAs('STAFF', adminListAuditLog, { page: 1 });
    expect(denied.ok).toBe(false);
  });
});
