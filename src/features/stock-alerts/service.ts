import type { Locale } from '@prisma/client';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { AppError } from '@/lib/errors';
import { dispatch } from '@/features/notifications';

function trimmedOrUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}

function contactIdentity(
  userId: string | null,
  phone: string | undefined,
  email: string | undefined,
  variantId: string,
): { userId: string } | { phone: string } | { email: string } {
  if (userId !== null) return { userId };
  if (phone !== undefined) return { phone };
  if (email !== undefined) return { email };
  throw new AppError('VALIDATION_ERROR', 'A phone number or email address is required', { variantId });
}

export async function subscribeStockAlert(input: {
  variantId: string;
  userId: string | null;
  phone?: string;
  email?: string;
  locale: Locale;
}): Promise<{ created: boolean }> {
  const phone = trimmedOrUndefined(input.phone);
  const email = trimmedOrUndefined(input.email)?.toLowerCase();
  const identity = contactIdentity(input.userId, phone, email, input.variantId);

  const variant = await db.productVariant.findFirst({
    where: { id: input.variantId, product: { deletedAt: null } },
    select: { id: true },
  });
  if (!variant)
    throw new AppError('PRODUCT_UNAVAILABLE', 'Variant not found', { variantId: input.variantId }, 404);

  const existing = await db.stockAlert.findFirst({
    where: { variantId: input.variantId, notifiedAt: null, ...identity },
    select: { id: true },
  });
  if (existing) return { created: false };

  await db.stockAlert.create({
    data: {
      variantId: input.variantId,
      userId: input.userId,
      phone: phone ?? null,
      email: email ?? null,
      locale: input.locale,
    },
  });
  return { created: true };
}

/** Notifies every subscriber of a variant that just came back in stock (C12, F6). At-most-once per alert row. */
export async function notifyBackInStock(variantId: string): Promise<{ notified: number }> {
  const variant = await db.productVariant.findUnique({
    where: { id: variantId },
    select: { id: true, product: { select: { name: true, slug: true } } },
  });
  if (!variant) return { notified: 0 };

  const alerts = await db.stockAlert.findMany({ where: { variantId, notifiedAt: null }, take: 500 });
  let notified = 0;
  for (const alert of alerts) {
    try {
      const res = await dispatch({
        templateKey: 'BACK_IN_STOCK',
        userId: alert.userId ?? undefined,
        phone: alert.phone ?? undefined,
        email: alert.email ?? undefined,
        locale: alert.locale,
        vars: {
          productName: variant.product.name,
          productUrl: `${env.NEXT_PUBLIC_APP_URL}/${alert.locale}/p/${variant.product.slug}`,
        },
        dedupeKey: `BACK_IN_STOCK:${alert.id}`,
      });
      if (res.status === 'SENT') notified += 1;
    } catch (err) {
      logger.error('back-in-stock notification failed', { err, alertId: alert.id });
    }
    await db.stockAlert.update({ where: { id: alert.id }, data: { notifiedAt: new Date() } });
  }
  return { notified };
}
