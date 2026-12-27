import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { dispatch } from '@/features/notifications';
import { AppError } from '@/lib/errors';
import type { AddressDTO } from '@/features/checkout';
import { toAddressDTO } from './dto';
import type { upsertAddressSchema } from './schemas';

export const DELETION_GRACE_DAYS = 30;

function hashedPhone(phone: string): string {
  return createHash('sha256').update(phone).digest('hex').slice(0, 8);
}

/** A9 / F11: mark for deletion, invalidate every session, and confirm by email. */
export async function requestAccountDeletionService(userId: string): Promise<void> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.deletionRequestedAt) return;
  const requestedAt = new Date();
  const scrubAt = new Date(requestedAt.getTime() + DELETION_GRACE_DAYS * 86_400_000);
  await db.user.update({
    where: { id: userId },
    data: { deletionRequestedAt: requestedAt, sessionVersion: { increment: 1 } },
  });
  await dispatch({
    templateKey: 'ACCOUNT_DELETION_SCHEDULED',
    userId,
    locale: user.locale,
    vars: {
      date: new Intl.DateTimeFormat(user.locale === 'so' ? 'so-SO' : 'en-KE', {
        dateStyle: 'long',
        timeZone: 'Africa/Nairobi',
      }).format(scrubAt),
    },
    dedupeKey: `ACCOUNT_DELETION_SCHEDULED:${userId}:${requestedAt.toISOString().slice(0, 10)}`,
  });
}

/** Called from Auth.js events.signIn: signing in within the grace period cancels the deletion. */
export async function cancelAccountDeletion(userId: string): Promise<void> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { deletionRequestedAt: true } });
  if (!user?.deletionRequestedAt) return;
  await db.user.update({ where: { id: userId }, data: { deletionRequestedAt: null } });
  logger.info('account deletion cancelled by sign-in', { userId });
}

/** 03 §5 PII scrub, run by the users/scrub-deleted cron. */
export async function scrubDeletedUsers(now = new Date()): Promise<{ scrubbed: number }> {
  const cutoff = new Date(now.getTime() - DELETION_GRACE_DAYS * 86_400_000);
  const users = await db.user.findMany({
    where: { deletionRequestedAt: { lte: cutoff }, deletedAt: null },
    select: { id: true, phone: true },
    take: 200,
  });
  for (const user of users) {
    const phoneHash = user.phone ? hashedPhone(user.phone) : null;
    await db.$transaction(async (tx) => {
      await tx.order.updateMany({
        where: { userId: user.id },
        data: {
          contactName: 'Deleted user',
          contactEmail: null,
          ...(phoneHash ? { contactPhone: phoneHash } : {}),
          shippingAddress: { redacted: true },
        },
      });
      await tx.address.deleteMany({ where: { userId: user.id } });
      await tx.wishlistItem.deleteMany({ where: { userId: user.id } });
      await tx.stockAlert.deleteMany({ where: { userId: user.id } });
      await tx.assistantConversation.deleteMany({ where: { userId: user.id } });
      await tx.recentlyViewed.deleteMany({ where: { userId: user.id } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.account.deleteMany({ where: { userId: user.id } });
      await tx.user.update({
        where: { id: user.id },
        data: {
          name: 'Deleted user',
          email: null,
          phone: null,
          image: null,
          deletedAt: now,
          sessionVersion: { increment: 1 },
        },
      });
    });
    logger.info('user PII scrubbed', { userId: user.id });
  }
  return { scrubbed: users.length };
}

export async function listAddressesService(userId: string): Promise<AddressDTO[]> {
  const rows = await db.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
  return rows.map(toAddressDTO);
}

export async function upsertAddressService(
  userId: string,
  input: z.infer<typeof upsertAddressSchema>,
): Promise<AddressDTO[]> {
  const count = await db.address.count({ where: { userId } });
  const shouldBeDefault = input.isDefault === true || count === 0;

  await db.$transaction(async (tx) => {
    if (input.id) {
      const owned = await tx.address.findFirst({ where: { id: input.id, userId }, select: { id: true } });
      if (!owned) throw new AppError('NOT_FOUND', 'Address not found', undefined, 404);
    }
    if (shouldBeDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    const data = {
      userId,
      label: input.label ?? null,
      fullName: input.fullName,
      phone: input.phone,
      country: input.country,
      city: input.city,
      district: input.district,
      street: input.street,
      landmark: input.landmark,
      directions: input.directions,
      isDefault: shouldBeDefault,
    };
    if (input.id) await tx.address.update({ where: { id: input.id }, data });
    else await tx.address.create({ data });
  });
  return listAddressesService(userId);
}

export async function deleteAddressService(userId: string, id: string): Promise<AddressDTO[]> {
  const owned = await db.address.findFirst({ where: { id, userId } });
  if (!owned) throw new AppError('NOT_FOUND', 'Address not found', undefined, 404);
  await db.$transaction(async (tx) => {
    await tx.address.delete({ where: { id } });
    if (owned.isDefault) {
      const next = await tx.address.findFirst({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
  return listAddressesService(userId);
}

export async function setDefaultAddressService(userId: string, id: string): Promise<AddressDTO[]> {
  const owned = await db.address.findFirst({ where: { id, userId }, select: { id: true } });
  if (!owned) throw new AppError('NOT_FOUND', 'Address not found', undefined, 404);
  await db.$transaction([
    db.address.updateMany({ where: { userId }, data: { isDefault: false } }),
    db.address.update({ where: { id }, data: { isDefault: true } }),
  ]);
  return listAddressesService(userId);
}
