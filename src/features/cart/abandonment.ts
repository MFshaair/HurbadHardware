import type { Locale } from '@prisma/client';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { dispatch } from '@/features/notifications';

export interface AbandonedCart {
  cartId: string;
  userId: string | null;
  phone: string | null;
  email: string | null;
  locale: Locale;
  name: string;
  itemCount: number;
}

const MAX_IDLE_HOURS = 28;
const DEFAULT_MIN_IDLE_HOURS = 4;

async function minIdleHours(): Promise<number> {
  const row = await db.setting.findUnique({ where: { key: 'cart.abandonHours' } });
  return typeof row?.value === 'number' ? row.value : DEFAULT_MIN_IDLE_HOURS;
}

export async function findAbandonedCarts(now = new Date()): Promise<AbandonedCart[]> {
  const minHours = await minIdleHours();
  const carts = await db.cart.findMany({
    where: {
      status: 'ACTIVE',
      reminderSentAt: null,
      lastActivityAt: {
        lte: new Date(now.getTime() - minHours * 3_600_000),
        gte: new Date(now.getTime() - MAX_IDLE_HOURS * 3_600_000),
      },
      items: { some: {} },
      OR: [{ userId: { not: null } }, { contactPhone: { not: null } }, { contactEmail: { not: null } }],
    },
    select: {
      id: true,
      userId: true,
      contactPhone: true,
      contactEmail: true,
      user: { select: { name: true, phone: true, email: true, locale: true } },
      items: { select: { quantity: true } },
    },
    take: 500,
  });

  return carts.map((c) => ({
    cartId: c.id,
    userId: c.userId,
    phone: c.user?.phone ?? c.contactPhone,
    email: c.user?.email ?? c.contactEmail,
    locale: c.user?.locale ?? 'en',
    name: c.user?.name?.split(' ')[0] ?? 'there',
    itemCount: c.items.reduce((n, i) => n + i.quantity, 0),
  }));
}

export async function sendAbandonmentReminder(cart: AbandonedCart): Promise<boolean> {
  const res = await dispatch({
    templateKey: 'CART_ABANDONED',
    userId: cart.userId ?? undefined,
    phone: cart.phone ?? undefined,
    email: cart.email ?? undefined,
    locale: cart.locale,
    vars: {
      name: cart.name,
      itemCount: cart.itemCount,
      cartUrl: `${env.NEXT_PUBLIC_APP_URL}/${cart.locale}/cart`,
    },
    dedupeKey: `CART_ABANDONED:${cart.cartId}`,
  });
  return res.status === 'SENT';
}

/** Marks every candidate as reminded (K5: once, even when consent blocked the send). */
export async function runCartAbandonment(now = new Date()): Promise<{ found: number; sent: number }> {
  const carts = await findAbandonedCarts(now);
  let sent = 0;
  for (const cart of carts) {
    try {
      if (await sendAbandonmentReminder(cart)) sent += 1;
    } catch (err) {
      logger.error('cart abandonment reminder failed', { err, cartId: cart.cartId });
    }
    await db.cart.update({ where: { id: cart.cartId }, data: { reminderSentAt: now } });
  }
  return { found: carts.length, sent };
}
