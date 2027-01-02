import type { CountryCode, OrderStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { REVENUE_STATUSES } from './reports';

export const ORDER_STATUS_ORDER: OrderStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
  'PAYMENT_FAILED',
];

const startOfUtcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export async function getDashboard(now: Date = new Date()) {
  const todayStart = startOfUtcDay(now);
  const day7 = new Date(todayStart.getTime() - 6 * 86_400_000);
  const day30 = new Date(todayStart.getTime() - 29 * 86_400_000);
  const revenueWhere = { status: { in: [...REVENUE_STATUSES] } };

  const [
    ordersLast30,
    ordersToday,
    statusCounts,
    pendingPayments,
    awaitingFulfilment,
    lowStockRows,
    recentOrders,
    pendingReviews,
    unansweredQuestions,
  ] = await Promise.all([
    db.order.findMany({
      where: { ...revenueWhere, createdAt: { gte: day30, lte: now } },
      select: { createdAt: true, totalUsdCents: true, country: true },
    }),
    db.order.count({ where: { ...revenueWhere, createdAt: { gte: todayStart, lte: now } } }),
    db.order.groupBy({ by: ['status'], _count: { _all: true } }),
    db.payment.count({ where: { status: { in: ['INITIATED', 'PENDING'] } } }),
    db.order.count({ where: { status: 'CONFIRMED' } }),
    db.inventoryLevel.findMany({
      include: {
        warehouse: { select: { code: true } },
        variant: {
          select: {
            id: true,
            sku: true,
            lowStockThreshold: true,
            product: { select: { id: true, name: true } },
            reservations: { where: { status: 'ACTIVE' }, select: { quantity: true, warehouseId: true } },
          },
        },
      },
      take: 500,
    }),
    db.order.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        orderNumber: true,
        createdAt: true,
        contactName: true,
        contactPhone: true,
        country: true,
        currency: true,
        totalMinor: true,
        totalUsdCents: true,
        status: true,
        fulfilmentType: true,
        _count: { select: { items: true } },
        payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { method: true, status: true } },
      },
    }),
    db.review.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 5,
      include: { product: { select: { name: true } }, user: { select: { name: true, phone: true } } },
    }),
    db.question.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 5,
      include: { product: { select: { name: true } }, user: { select: { name: true, phone: true } } },
    }),
  ]);

  const sumFrom = (from: Date) =>
    ordersLast30.filter((o) => o.createdAt >= from).reduce((s, o) => s + o.totalUsdCents, 0);
  const revenue30 = sumFrom(day30);
  const count30 = ordersLast30.length;

  // 30 zero-filled daily points so the chart has no gaps.
  const buckets = new Map<string, { revenueUsdCents: number; orders: number }>();
  for (let i = 0; i < 30; i += 1) {
    buckets.set(isoDay(new Date(day30.getTime() + i * 86_400_000)), { revenueUsdCents: 0, orders: 0 });
  }
  for (const o of ordersLast30) {
    const bucket = buckets.get(isoDay(o.createdAt));
    if (bucket) {
      bucket.revenueUsdCents += o.totalUsdCents;
      bucket.orders += 1;
    }
  }

  const byCountry = new Map<CountryCode, number>();
  for (const o of ordersLast30) byCountry.set(o.country, (byCountry.get(o.country) ?? 0) + o.totalUsdCents);

  const statusMap = new Map(statusCounts.map((s) => [s.status, s._count._all]));

  const lowStock = lowStockRows
    .map((l) => {
      const reserved = l.variant.reservations
        .filter((r) => r.warehouseId === l.warehouseId)
        .reduce((s, r) => s + r.quantity, 0);
      return {
        variantId: l.variant.id,
        sku: l.variant.sku,
        productId: l.variant.product.id,
        productName: l.variant.product.name,
        warehouseCode: l.warehouse.code,
        available: Math.max(0, l.onHand - reserved),
        threshold: l.variant.lowStockThreshold,
      };
    })
    .filter((l) => l.available <= l.threshold)
    .sort((a, b) => a.available - b.available)
    .slice(0, 20);

  return {
    kpis: {
      revenueTodayUsdCents: sumFrom(todayStart),
      revenue7dUsdCents: sumFrom(day7),
      revenue30dUsdCents: revenue30,
      ordersToday,
      aov30dUsdCents: count30 === 0 ? 0 : Math.round(revenue30 / count30),
      pendingPayments,
      awaitingFulfilment,
    },
    dailySeries: [...buckets.entries()].map(([date, v]) => ({ date, ...v })),
    ordersByStatus: ORDER_STATUS_ORDER.map((status) => ({ status, count: statusMap.get(status) ?? 0 })),
    revenueByCountry: [...byCountry.entries()]
      .map(([country, revenueUsdCents]) => ({ country, revenueUsdCents }))
      .sort((a, b) => b.revenueUsdCents - a.revenueUsdCents),
    lowStock,
    recentOrders: recentOrders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      createdAt: o.createdAt.toISOString(),
      contactName: o.contactName,
      contactPhone: o.contactPhone,
      country: o.country,
      itemCount: o._count.items,
      currency: o.currency,
      totalMinor: o.totalMinor,
      totalUsdCents: o.totalUsdCents,
      paymentMethod: o.payments[0]?.method ?? null,
      paymentStatus: o.payments[0]?.status ?? null,
      status: o.status,
      fulfilmentType: o.fulfilmentType,
    })),
    pendingReviews: pendingReviews.map((r) => ({
      id: r.id,
      productName: r.product.name,
      rating: r.rating,
      body: r.body,
      author: r.user.name ?? r.user.phone ?? 'customer',
    })),
    unansweredQuestions: unansweredQuestions.map((q) => ({
      id: q.id,
      productName: q.product.name,
      body: q.body,
      author: q.user.name ?? q.user.phone ?? 'customer',
    })),
  };
}

export type DashboardDTO = Awaited<ReturnType<typeof getDashboard>>;
