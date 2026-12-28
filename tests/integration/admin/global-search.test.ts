import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createOrder, createProduct, createUser } from '../../fixtures/factories';
import { adminGlobalSearch } from '@/features/admin/admin-actions';

describe('adminGlobalSearch', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('finds orders by number and phone, products by name/sku, customers by phone/email', async () => {
    const user = await createUser({ phone: '+252612345678', email: 'ali@example.com', name: 'Ali' });
    const order = await createOrder({
      status: 'CONFIRMED',
      userId: user.id,
      contactPhone: '+252612345678',
    });
    await createProduct({ name: 'Galaxy S25', sku: 'SAM-S25' });
    const byNumber = await callAs('STAFF', adminGlobalSearch, { q: order.orderNumber });
    expect(byNumber.ok && byNumber.data.orders[0]?.orderNumber).toBe(order.orderNumber);
    const byPhone = await callAs('STAFF', adminGlobalSearch, { q: '612345678' });
    expect(byPhone.ok && byPhone.data.orders.length).toBe(1);
    expect(byPhone.ok && byPhone.data.customers[0]?.id).toBe(user.id);
    const bySku = await callAs('STAFF', adminGlobalSearch, { q: 'sam-s25' });
    expect(bySku.ok && bySku.data.products[0]?.sku).toBe('SAM-S25');
  });

  it('rejects customers and short queries', async () => {
    const r = await callAs('CUSTOMER', adminGlobalSearch, { q: 'abc' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('FORBIDDEN');
    const v = await callAs('STAFF', adminGlobalSearch, { q: 'a' });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.error.code).toBe('VALIDATION_ERROR');
  });
});
