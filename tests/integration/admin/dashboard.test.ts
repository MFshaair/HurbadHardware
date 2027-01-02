import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createOrder, createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import { getDashboard } from '@/features/admin/dashboard-queries';
import { adminGetDashboard } from '@/features/admin/dashboard-actions';

const NOW = new Date('2026-09-13T12:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

describe('dashboard', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('computes today / 7-day / 30-day revenue and excludes non-revenue statuses', async () => {
    await createOrder({ status: 'DELIVERED', totalUsdCents: 10000, createdAt: NOW });
    await createOrder({ status: 'CONFIRMED', totalUsdCents: 20000, createdAt: daysAgo(5) });
    await createOrder({ status: 'SHIPPED', totalUsdCents: 30000, createdAt: daysAgo(20) });
    await createOrder({ status: 'DELIVERED', totalUsdCents: 90000, createdAt: daysAgo(40) });
    await createOrder({ status: 'CANCELLED', totalUsdCents: 50000, createdAt: NOW });

    const d = await getDashboard(NOW);
    expect(d.kpis.revenueTodayUsdCents).toBe(10000);
    expect(d.kpis.revenue7dUsdCents).toBe(30000);
    expect(d.kpis.revenue30dUsdCents).toBe(60000);
    expect(d.kpis.ordersToday).toBe(1);
    expect(d.kpis.aov30dUsdCents).toBe(20000);
    expect(d.kpis.awaitingFulfilment).toBe(1); // the CONFIRMED order
  });

  it('returns exactly 30 daily points with zero-filled gaps and a fixed status order', async () => {
    await createOrder({ status: 'DELIVERED', totalUsdCents: 1000, createdAt: daysAgo(3) });
    const d = await getDashboard(NOW);
    expect(d.dailySeries).toHaveLength(30);
    expect(d.dailySeries[0]?.date).toBe('2026-08-15');
    expect(d.dailySeries.at(-1)?.date).toBe('2026-09-13');
    expect(d.dailySeries.filter((p) => p.revenueUsdCents > 0)).toHaveLength(1);
    expect(d.ordersByStatus.map((s) => s.status)).toEqual([
      'PENDING_PAYMENT',
      'CONFIRMED',
      'PROCESSING',
      'SHIPPED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'CANCELLED',
      'REFUNDED',
      'PAYMENT_FAILED',
    ]);
  });

  it('lists low stock, recent orders and moderation queues, and is staff-gated', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 1 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await db.productVariant.update({ where: { id: variant.id }, data: { lowStockThreshold: 5 } });
    await createOrder({ status: 'CONFIRMED' });

    const d = await getDashboard(NOW);
    expect(d.lowStock.some((l) => l.sku === variant.sku)).toBe(true);
    expect(d.recentOrders.length).toBe(1);
    expect((await callAs('CUSTOMER', adminGetDashboard, {})).ok).toBe(false);
    expect((await callAs('STAFF', adminGetDashboard, {})).ok).toBe(true);
  });
});
