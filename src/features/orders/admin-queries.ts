import type {
  CountryCode,
  CurrencyCode,
  FulfilmentType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { db } from '@/lib/db';
import { skipTake } from '@/features/admin/table-params';
import type { AdminListOrdersInput } from './schemas';

export interface AdminOrderRowDTO {
  id: string;
  orderNumber: string;
  createdAt: string;
  contactName: string;
  contactPhone: string;
  country: CountryCode;
  itemCount: number;
  currency: CurrencyCode;
  totalMinor: number;
  totalUsdCents: number;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus | null;
  status: OrderStatus;
  fulfilmentType: FulfilmentType;
}

/** 09-admin.md §2.7 saved views. */
export const SAVED_VIEWS = [
  { key: 'needs-action', label: 'Needs action', query: { status: 'CONFIRMED' } },
  { key: 'pending-payment', label: 'Pending payment', query: { status: 'PENDING_PAYMENT' } },
  { key: 'shipped', label: 'Shipped', query: { status: 'SHIPPED' } },
] as const;

export async function listAdminOrders(
  p: AdminListOrdersInput,
): Promise<{ items: AdminOrderRowDTO[]; total: number }> {
  const digits = p.q?.replace(/\D/g, '') ?? '';
  const where: Prisma.OrderWhereInput = {
    ...(p.status ? { status: p.status } : {}),
    ...(p.country ? { country: p.country } : {}),
    ...(p.method ? { payments: { some: { method: p.method } } } : {}),
    ...((p.dateFrom ?? p.dateTo)
      ? {
          createdAt: {
            ...(p.dateFrom ? { gte: new Date(p.dateFrom) } : {}),
            ...(p.dateTo ? { lte: new Date(p.dateTo) } : {}),
          },
        }
      : {}),
    ...(p.q
      ? {
          OR: [
            { orderNumber: { contains: p.q.toUpperCase() } },
            { contactName: { contains: p.q, mode: 'insensitive' } },
            ...(digits.length >= 6 ? [{ contactPhone: { contains: digits } }] : []),
            { contactEmail: { contains: p.q.toLowerCase() } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...skipTake(p.page),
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
    db.order.count({ where }),
  ]);

  return {
    items: rows.map((o) => ({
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
    total,
  };
}
