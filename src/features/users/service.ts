import { createHash } from 'node:crypto';
import type { NotificationChannel } from '@prisma/client';
import type { z } from 'zod';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { dispatch } from '@/features/notifications';
import { AppError } from '@/lib/errors';
import type { AddressDTO } from '@/features/checkout';
import { requestOtp, verifyOtp } from '@/features/auth/otp';
import { toAddressDTO, toUserDTO, type UserDTO } from './dto';
import { normaliseEmail, normalisePhone } from './normalise';
import type { upsertAddressSchema, updateProfileSchema } from './schemas';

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

/**
 * 03 §5 PII scrub for one user: anonymises the profile and order contact snapshots while keeping
 * the orders themselves. Shared by the `users/scrub-deleted` cron (`scrubDeletedUsers`, 30-day
 * grace period) and the admin-triggered immediate scrub (Task 17).
 */
export async function scrubUser(userId: string, now: Date = new Date()): Promise<void> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, phone: true } });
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

/** 03 §5 PII scrub, run by the users/scrub-deleted cron. */
export async function scrubDeletedUsers(now = new Date()): Promise<{ scrubbed: number }> {
  const cutoff = new Date(now.getTime() - DELETION_GRACE_DAYS * 86_400_000);
  const users = await db.user.findMany({
    where: { deletionRequestedAt: { lte: cutoff }, deletedAt: null },
    select: { id: true },
    take: 200,
  });
  for (const user of users) await scrubUser(user.id, now);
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

export async function updateProfileService(
  userId: string,
  input: z.infer<typeof updateProfileSchema>,
): Promise<UserDTO> {
  const email = input.email !== undefined ? normaliseEmail(input.email) : undefined;
  if (email !== undefined) {
    const clash = await db.user.findFirst({ where: { email, id: { not: userId } }, select: { id: true } });
    if (clash) throw new AppError('EMAIL_ALREADY_USED', 'That email is already in use');
  }
  const user = await db.user.update({
    where: { id: userId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(email !== undefined ? { email, emailVerified: null } : {}),
      ...(input.locale !== undefined ? { locale: input.locale } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.preferredChannel !== undefined ? { preferredChannel: input.preferredChannel } : {}),
      ...(input.whatsappOptIn !== undefined ? { whatsappOptIn: input.whatsappOptIn } : {}),
      ...(input.smsOptIn !== undefined ? { smsOptIn: input.smsOptIn } : {}),
      ...(input.emailOptIn !== undefined ? { emailOptIn: input.emailOptIn } : {}),
    },
  });
  return toUserDTO(user);
}

/** A4: changing the phone requires re-verification, so this only sends an OTP; the phone itself
 * is swapped by confirmPhoneChangeService once the code checks out. */
export async function requestPhoneChangeService(
  userId: string,
  rawPhone: string,
  ip: string,
): Promise<{ channelUsed: NotificationChannel }> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const phone = normalisePhone(rawPhone, user.country);
  const clash = await db.user.findFirst({ where: { phone, id: { not: userId } }, select: { id: true } });
  if (clash) throw new AppError('PHONE_ALREADY_USED', 'That phone number is already in use');
  const { channelUsed } = await requestOtp({
    phone,
    channel: user.preferredChannel === 'EMAIL' ? 'SMS' : user.preferredChannel,
    locale: user.locale,
    ip,
  });
  return { channelUsed };
}

export async function confirmPhoneChangeService(
  userId: string,
  rawPhone: string,
  code: string,
): Promise<UserDTO> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const phone = normalisePhone(rawPhone, user.country);
  // verifyOtp throws OTP_INVALID/OTP_EXPIRED/OTP_LOCKED/RATE_LIMITED itself on failure.
  await verifyOtp({ phone, code });
  const clash = await db.user.findFirst({ where: { phone, id: { not: userId } }, select: { id: true } });
  if (clash) throw new AppError('PHONE_ALREADY_USED', 'That phone number is already in use');
  const updated = await db.user.update({
    where: { id: userId },
    data: { phone, phoneVerified: new Date() },
  });
  return toUserDTO(updated);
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

/** 09 §2.8 block/unblock. Bumping sessionVersion signs the customer out everywhere (11-security.md §1). */
export async function blockUser(userId: string, isBlocked: boolean, reason: string | null) {
  const before = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, isBlocked: true, blockedReason: true, sessionVersion: true, role: true },
  });
  if (!before) throw new AppError('NOT_FOUND', 'User not found', undefined, 404);
  if (before.role !== 'CUSTOMER') {
    throw new AppError(
      'FORBIDDEN',
      'Only customer accounts can be blocked here; change staff roles in Settings',
      undefined,
      403,
    );
  }
  const after = await db.user.update({
    where: { id: userId },
    data: { isBlocked, blockedReason: isBlocked ? reason : null, sessionVersion: { increment: 1 } },
    select: { id: true, isBlocked: true, blockedReason: true, sessionVersion: true },
  });
  return { before, after };
}

export async function addCustomerNote(userId: string, authorId: string, body: string) {
  const exists = await db.user.count({ where: { id: userId } });
  if (exists === 0) throw new AppError('NOT_FOUND', 'User not found', undefined, 404);
  return db.customerNote.create({ data: { userId, authorId, body } });
}

/** Machine-readable export of everything the store holds about this customer. */
export async function exportCustomerJson(userId: string): Promise<Record<string, unknown>> {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: {
      addresses: true,
      orders: {
        include: {
          items: true,
          payments: {
            select: {
              method: true,
              status: true,
              amountUsdCents: true,
              currency: true,
              amountMinor: true,
              createdAt: true,
            },
          },
          shipments: { include: { events: true } },
        },
      },
      loyaltyTxs: true,
      reviews: true,
      questions: { include: { answers: true } },
      notifications: {
        select: { templateKey: true, channel: true, recipient: true, status: true, createdAt: true },
      },
      wishlistItems: { select: { productId: true, createdAt: true } },
      customerNotes: { select: { body: true, createdAt: true } },
    },
  });
  if (!user) throw new AppError('NOT_FOUND', 'User not found', undefined, 404);
  return {
    exportedAt: new Date().toISOString(),
    profile: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      locale: user.locale,
      currency: user.currency,
      country: user.country,
      whatsappOptIn: user.whatsappOptIn,
      smsOptIn: user.smsOptIn,
      emailOptIn: user.emailOptIn,
      createdAt: user.createdAt.toISOString(),
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      isBlocked: user.isBlocked,
      deletionRequestedAt: user.deletionRequestedAt?.toISOString() ?? null,
    },
    addresses: user.addresses,
    orders: user.orders,
    loyalty: user.loyaltyTxs,
    reviews: user.reviews,
    questions: user.questions,
    notifications: user.notifications,
    wishlist: user.wishlistItems,
    staffNotes: user.customerNotes,
  };
}
