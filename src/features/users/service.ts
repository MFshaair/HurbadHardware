import { createHash } from 'node:crypto';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { dispatch } from '@/features/notifications';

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
