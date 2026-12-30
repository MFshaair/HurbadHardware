import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createOrder, createUser } from '../../fixtures/factories';
import { db } from '@/lib/db';
import {
  adminAddCustomerNote,
  adminBlockCustomer,
  adminExportCustomer,
  adminScrubCustomer,
} from '@/features/users/admin-actions';
import { listAdminCustomers } from '@/features/users/admin-queries';

describe('customer admin', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('lists customers with order counts and lifetime spend', async () => {
    const user = await createUser({ name: 'Ali Hassan', phone: '+252612345678', email: 'ali@example.com' });
    await createOrder({ status: 'DELIVERED', userId: user.id, totalUsdCents: 30000 });
    await createOrder({ status: 'CANCELLED', userId: user.id, totalUsdCents: 10000 });

    // seedStaff() also seeds one CUSTOMER-role account (customer@test.local), so the total
    // includes that one too, alongside the "Ali Hassan" user this test is about.
    const { items, total } = await listAdminCustomers({ page: 1 });
    expect(total).toBe(2);
    const row = items.find((i) => i.id === user.id);
    expect(row?.orderCount).toBe(2);
    expect(row?.spendUsdCents).toBe(30000); // cancelled orders excluded
    expect((await listAdminCustomers({ q: '612345678', page: 1 })).items[0]?.id).toBe(user.id);
  });

  it('blocking is admin-only, bumps sessionVersion and audits', async () => {
    const user = await createUser({ name: 'Blocked Guy' });
    expect(
      (await callAs('MANAGER', adminBlockCustomer, { userId: user.id, isBlocked: true, reason: 'Fraud' })).ok,
    ).toBe(false);

    const res = await callAs('ADMIN', adminBlockCustomer, {
      userId: user.id,
      isBlocked: true,
      reason: 'Fraud',
    });
    expect(res.ok).toBe(true);
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.isBlocked).toBe(true);
    expect(after.blockedReason).toBe('Fraud');
    expect(after.sessionVersion).toBe(user.sessionVersion + 1);
    const log = await db.auditLog.findFirstOrThrow({
      where: { entityType: 'User', entityId: user.id, action: 'UPDATE' },
    });
    expect(log.after).toMatchObject({ isBlocked: true });
  });

  it('staff can add notes and export a customer JSON, and the export is audited as EXPORT', async () => {
    const user = await createUser({ name: 'Ali', email: 'ali@example.com' });
    await createOrder({ status: 'DELIVERED', userId: user.id });

    expect(
      (await callAs('STAFF', adminAddCustomerNote, { userId: user.id, body: 'Called about warranty' })).ok,
    ).toBe(true);
    expect(await db.customerNote.count({ where: { userId: user.id } })).toBe(1);

    const exported = await callAs('STAFF', adminExportCustomer, { userId: user.id });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    expect(exported.data.json).toMatchObject({ profile: { email: 'ali@example.com' } });
    expect(Array.isArray((exported.data.json as { orders: unknown[] }).orders)).toBe(true);
    const log = await db.auditLog.findFirstOrThrow({
      where: { entityType: 'User', entityId: user.id, action: 'EXPORT' },
    });
    expect(log).toBeTruthy();
  });

  it('scrub is admin-only and anonymises the profile while keeping orders', async () => {
    const user = await createUser({ name: 'To Scrub', email: 'scrub@example.com', phone: '+252611111111' });
    const order = await createOrder({ status: 'DELIVERED', userId: user.id });
    expect((await callAs('STAFF', adminScrubCustomer, { userId: user.id })).ok).toBe(false);
    expect((await callAs('ADMIN', adminScrubCustomer, { userId: user.id })).ok).toBe(true);
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.email).toBeNull();
    expect(after.phone).toBeNull();
    expect(after.deletedAt).not.toBeNull();
    expect(await db.order.findUnique({ where: { id: order.id } })).not.toBeNull();
  });
});
