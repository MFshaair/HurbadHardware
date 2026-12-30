import { db } from '@/lib/db';
import { getStorage } from '@/lib/providers';
import { toCsv } from '@/lib/csv';
import { REPORT_COLUMNS, type ReportKey, type ReportRange } from './reports-schemas';

/** Statuses that count as revenue (09-admin.md §2.1). */
export const REVENUE_STATUSES = [
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export async function buildReport(
  key: ReportKey,
  range: ReportRange,
): Promise<Record<string, string | number | null>[]> {
  const gte = new Date(range.dateFrom);
  const lte = new Date(range.dateTo);
  const orderWhere = { createdAt: { gte, lte }, status: { in: [...REVENUE_STATUSES] } };

  if (key === 'orders') {
    const rows = await db.order.findMany({
      where: orderWhere,
      orderBy: { createdAt: 'asc' },
      select: {
        orderNumber: true,
        createdAt: true,
        status: true,
        country: true,
        contactName: true,
        contactPhone: true,
        currency: true,
        totalMinor: true,
        totalUsdCents: true,
        fulfilmentType: true,
        _count: { select: { items: true } },
        payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { method: true } },
      },
    });
    return rows.map((o) => ({
      orderNumber: o.orderNumber,
      createdAt: o.createdAt.toISOString(),
      status: o.status,
      country: o.country,
      customer: o.contactName,
      phone: o.contactPhone,
      itemCount: o._count.items,
      currency: o.currency,
      totalMinor: o.totalMinor,
      totalUsdCents: o.totalUsdCents,
      paymentMethod: o.payments[0]?.method ?? null,
      fulfilmentType: o.fulfilmentType,
    }));
  }

  if (key === 'sales-by-product') {
    const items = await db.orderItem.findMany({
      where: { order: orderWhere },
      select: { sku: true, productName: true, quantity: true, lineTotalUsdCents: true, orderId: true },
    });
    const byKey = new Map<
      string,
      { sku: string; productName: string; quantity: number; revenueUsdCents: number; orders: Set<string> }
    >();
    for (const i of items) {
      const entry = byKey.get(i.sku) ?? {
        sku: i.sku,
        productName: i.productName,
        quantity: 0,
        revenueUsdCents: 0,
        orders: new Set<string>(),
      };
      entry.quantity += i.quantity;
      entry.revenueUsdCents += i.lineTotalUsdCents;
      entry.orders.add(i.orderId);
      byKey.set(i.sku, entry);
    }
    return [...byKey.values()]
      .sort((a, b) => b.revenueUsdCents - a.revenueUsdCents || a.sku.localeCompare(b.sku))
      .map((e) => ({
        sku: e.sku,
        productName: e.productName,
        quantity: e.quantity,
        revenueUsdCents: e.revenueUsdCents,
        orders: e.orders.size,
      }));
  }

  if (key === 'sales-by-category') {
    const items = await db.orderItem.findMany({
      where: { order: orderWhere },
      select: {
        quantity: true,
        lineTotalUsdCents: true,
        orderId: true,
        variant: { select: { product: { select: { category: { select: { path: true } } } } } },
      },
    });
    const byPath = new Map<
      string,
      { categoryPath: string; quantity: number; revenueUsdCents: number; orders: Set<string> }
    >();
    for (const i of items) {
      const path = i.variant.product.category.path;
      const entry = byPath.get(path) ?? {
        categoryPath: path,
        quantity: 0,
        revenueUsdCents: 0,
        orders: new Set<string>(),
      };
      entry.quantity += i.quantity;
      entry.revenueUsdCents += i.lineTotalUsdCents;
      entry.orders.add(i.orderId);
      byPath.set(path, entry);
    }
    return [...byPath.values()]
      .sort((a, b) => b.revenueUsdCents - a.revenueUsdCents || a.categoryPath.localeCompare(b.categoryPath))
      .map((e) => ({
        categoryPath: e.categoryPath,
        quantity: e.quantity,
        revenueUsdCents: e.revenueUsdCents,
        orders: e.orders.size,
      }));
  }

  const payments = await db.payment.findMany({
    where: { createdAt: { gte, lte }, status: { in: ['SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } },
    select: {
      method: true,
      provider: true,
      amountUsdCents: true,
      refunds: { select: { amountUsdCents: true, status: true } },
    },
  });
  const byMethod = new Map<
    string,
    { method: string; provider: string; payments: number; amountUsdCents: number; refundedUsdCents: number }
  >();
  for (const p of payments) {
    const entry = byMethod.get(p.method) ?? {
      method: p.method,
      provider: p.provider,
      payments: 0,
      amountUsdCents: 0,
      refundedUsdCents: 0,
    };
    entry.payments += 1;
    entry.amountUsdCents += p.amountUsdCents;
    entry.refundedUsdCents += p.refunds
      .filter((r) => r.status === 'SUCCEEDED' || r.status === 'MANUAL')
      .reduce((s, r) => s + r.amountUsdCents, 0);
    byMethod.set(p.method, entry);
  }
  return [...byMethod.values()].sort((a, b) => b.amountUsdCents - a.amountUsdCents);
}

/** Renders the report to CSV, stores it via the configured object storage and returns a 15-minute signed download URL. */
export async function exportReport(key: ReportKey, range: ReportRange) {
  const rows = await buildReport(key, range);
  const csv = toCsv(rows, REPORT_COLUMNS[key]);
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '');
  const objectKey = `reports/${key}-${range.dateFrom.slice(0, 10)}_${range.dateTo.slice(0, 10)}-${stamp}.csv`;
  const storage = getStorage();
  await storage.put(objectKey, Buffer.from(csv, 'utf8'), 'text/csv; charset=utf-8');
  const url = await storage.presignDownload(objectKey, 900, objectKey.split('/').pop());
  return { url, key: objectKey, rows: rows.length };
}
