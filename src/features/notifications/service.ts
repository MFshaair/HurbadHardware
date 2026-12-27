import { Prisma, type Locale, type NotificationChannel, type NotificationTemplateKey } from '@prisma/client';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';

export interface RequestNotificationInput {
  templateKey: NotificationTemplateKey;
  userId?: string;
  phone?: string;
  email?: string;
  locale: Locale;
  vars: Record<string, string | number>;
  dedupeKey: string;
  channelOverride?: NotificationChannel;
}

/**
 * Phase 3: queue only. Inserts a NotificationLog(QUEUED) row so the intent is durable
 * and deduplicated. Phase 4 replaces the body with an Inngest emit; the signature must not change.
 */
export async function requestNotification(input: RequestNotificationInput): Promise<void> {
  const channel: NotificationChannel = input.channelOverride ?? (input.phone ? 'WHATSAPP' : 'EMAIL');
  const recipient = input.phone ?? input.email ?? '';
  try {
    await db.notificationLog.create({
      data: {
        userId: input.userId ?? null,
        templateKey: input.templateKey,
        channel,
        recipient,
        locale: input.locale,
        status: 'QUEUED',
        payload: input.vars,
        dedupeKey: input.dedupeKey,
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      logger.info('notification deduped', { dedupeKey: input.dedupeKey });
      return;
    }
    throw e;
  }
}
