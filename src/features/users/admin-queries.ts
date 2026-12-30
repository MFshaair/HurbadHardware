import type { CountryCode, Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { skipTake } from '@/features/admin/table-params';
import type { AdminListCustomersInput } from './schemas';

const SPEND_STATUSES = ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;

export interface AdminCustomerRowDTO {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  country: CountryCode;
  orderCount: number;
  spendUsdCents: number;
  createdAt: string;
  isBlocked: boolean;
}

export async function listAdminCustomers(
  p: AdminListCustomersInput,
): Promise<{ items: AdminCustomerRowDTO[]; total: number }> {
  const digits = p.q?.replace(/\D/g, '') ?? '';
  const where: Prisma.UserWhereInput = {
    role: 'CUSTOMER',
    ...(p.country ? { country: p.country } : {}),
    ...(p.blocked ? { isBlocked: p.blocked === '1' } : {}),
    ...(p.q
      ? {
          OR: [
            { name: { contains: p.q, mode: 'insensitive' } },
            { email: { contains: p.q.toLowerCase() } },
            ...(digits.length >= 6 ? [{ phone: { contains: digits } }] : []),
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...skipTake(p.page),
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        country: true,
        createdAt: true,
        isBlocked: true,
        _count: { select: { orders: true } },
        orders: { where: { status: { in: [...SPEND_STATUSES] } }, select: { totalUsdCents: true } },
      },
    }),
    db.user.count({ where }),
  ]);
  return {
    items: rows.map((u) => ({
      id: u.id,
      name: u.name,
      phone: u.phone,
      email: u.email,
      country: u.country,
      orderCount: u._count.orders,
      spendUsdCents: u.orders.reduce((s, o) => s + o.totalUsdCents, 0),
      createdAt: u.createdAt.toISOString(),
      isBlocked: u.isBlocked,
    })),
    total,
  };
}

export async function getAdminCustomer(userId: string) {
  const u = await db.user.findUnique({
    where: { id: userId },
    include: {
      addresses: { orderBy: { isDefault: 'desc' } },
      orders: {
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          createdAt: true,
          totalUsdCents: true,
          currency: true,
          totalMinor: true,
        },
      },
      loyaltyTxs: { orderBy: { createdAt: 'desc' }, take: 50 },
      customerNotes: {
        orderBy: { createdAt: 'desc' },
        include: { author: { select: { name: true, email: true } } },
      },
      notifications: {
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          templateKey: true,
          channel: true,
          recipient: true,
          status: true,
          createdAt: true,
        },
      },
    },
  });
  if (!u) return null;
  const loyaltyBalance = u.loyaltyTxs.reduce((s, t) => s + t.points, 0);
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    country: u.country,
    locale: u.locale,
    currency: u.currency,
    isBlocked: u.isBlocked,
    blockedReason: u.blockedReason,
    deletedAt: u.deletedAt?.toISOString() ?? null,
    deletionRequestedAt: u.deletionRequestedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    channels: {
      whatsappOptIn: u.whatsappOptIn,
      smsOptIn: u.smsOptIn,
      emailOptIn: u.emailOptIn,
      preferred: u.preferredChannel,
    },
    addresses: u.addresses,
    orders: u.orders.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() })),
    loyalty: {
      balance: loyaltyBalance,
      ledger: u.loyaltyTxs.map((t) => ({
        id: t.id,
        type: t.type,
        points: t.points,
        note: t.note,
        createdAt: t.createdAt.toISOString(),
        expiresAt: t.expiresAt?.toISOString() ?? null,
      })),
    },
    notes: u.customerNotes.map((n) => ({
      id: n.id,
      body: n.body,
      createdAt: n.createdAt.toISOString(),
      author: n.author.name ?? n.author.email ?? 'staff',
    })),
    notifications: u.notifications.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
  };
}

export type AdminCustomerDetailDTO = NonNullable<Awaited<ReturnType<typeof getAdminCustomer>>>;
