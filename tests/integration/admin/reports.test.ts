import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createOrder, createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import { getStorage } from '@/lib/providers';
import { buildReport } from '@/features/admin/reports';
import { adminExportOrdersCsv, adminExportSalesByProductCsv } from '@/features/admin/reports-actions';

// A wide, clock-relative window rather than a hardcoded year: Payment.createdAt always stamps
// the real current time (the factory has no override for it), so a fixed-year range goes stale
// the moment the container's clock crosses into the next year (as it did mid-session here).
const nowYear = new Date().getUTCFullYear();
const RANGE = {
  dateFrom: new Date(Date.UTC(nowYear - 5, 0, 1)).toISOString(),
  dateTo: new Date(Date.UTC(nowYear + 5, 0, 1)).toISOString(),
};

describe('reports', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('the orders report has one row per order with totals in both currencies', async () => {
    const order = await createOrder({
      status: 'DELIVERED',
      currency: 'KES',
      totalUsdCents: 30000,
      totalMinor: 3_900_000,
    });
    await createOrder({ status: 'CANCELLED' }); // excluded: not a revenue status
    const rows = await buildReport('orders', RANGE);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      orderNumber: order.orderNumber,
      status: 'DELIVERED',
      currency: 'KES',
      totalUsdCents: 30000,
      totalMinor: 3_900_000,
    });
  });

  it('sales-by-product aggregates quantity and revenue per SKU, highest revenue first', async () => {
    const alpha = await createProduct({
      name: 'Alpha',
      variants: [{ sku: 'A-1', priceUsdCents: 1000, stock: 10 }],
    });
    const beta = await createProduct({
      name: 'Beta',
      variants: [{ sku: 'B-1', priceUsdCents: 5000, stock: 10 }],
    });
    const alphaVariant = await db.productVariant.findFirstOrThrow({ where: { productId: alpha.id } });
    const betaVariant = await db.productVariant.findFirstOrThrow({ where: { productId: beta.id } });

    await createOrder({
      status: 'DELIVERED',
      items: [
        { variantId: alphaVariant.id, quantity: 2, unitPriceUsdCents: 1000 },
        { variantId: betaVariant.id, quantity: 1, unitPriceUsdCents: 5000 },
      ],
    });
    await createOrder({
      status: 'DELIVERED',
      items: [{ variantId: alphaVariant.id, quantity: 3, unitPriceUsdCents: 1000 }],
    });

    const rows = await buildReport('sales-by-product', RANGE);
    expect(rows.map((r) => r.sku)).toEqual(['A-1', 'B-1']);
    expect(rows[0]).toMatchObject({ sku: 'A-1', quantity: 5, revenueUsdCents: 5000 });
    expect(rows[1]).toMatchObject({ sku: 'B-1', quantity: 1, revenueUsdCents: 5000 });
  });

  it('payment-breakdown groups by method with counts and totals', async () => {
    await createOrder({ status: 'DELIVERED', paymentMethod: 'EVC_PLUS', paid: true, totalUsdCents: 10000 });
    await createOrder({ status: 'DELIVERED', paymentMethod: 'EVC_PLUS', paid: true, totalUsdCents: 20000 });
    await createOrder({ status: 'DELIVERED', paymentMethod: 'COD', paid: true, totalUsdCents: 5000 });
    const rows = await buildReport('payment-breakdown', RANGE);
    expect(rows.find((r) => r.method === 'EVC_PLUS')).toMatchObject({ payments: 2, amountUsdCents: 30000 });
    expect(rows.find((r) => r.method === 'COD')).toMatchObject({ payments: 1, amountUsdCents: 5000 });
  });

  it('exporting writes a CSV to storage, returns a signed URL and audits EXPORT — manager only', async () => {
    const order = await createOrder({ status: 'DELIVERED' });
    expect((await callAs('STAFF', adminExportOrdersCsv, RANGE)).ok).toBe(false);

    const res = await callAs('MANAGER', adminExportOrdersCsv, RANGE);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.url).toContain('/__fake/download/');
    expect(res.data.key).toMatch(/^reports\/orders-/);

    const stored = (await getStorage().get(res.data.key)).toString('utf8');
    expect(stored.startsWith('\uFEFF')).toBe(true);
    expect(stored).toContain('Order number');
    expect(stored).toContain(order.orderNumber);

    const log = await db.auditLog.findFirstOrThrow({ where: { entityType: 'Report', action: 'EXPORT' } });
    expect(log.after).toMatchObject({ report: 'orders' });

    expect((await callAs('MANAGER', adminExportSalesByProductCsv, RANGE)).ok).toBe(true);
  });
});
