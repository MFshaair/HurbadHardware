import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { inngest } from '@/lib/inngest/client';
import { notificationRequestedSchema, type NotificationRequestedData } from '@/lib/inngest/events';
import { AppError } from '@/lib/errors';
import { TEMPLATES } from './templates';

export type RequestNotificationInput = NotificationRequestedData;

/**
 * Phase 4: still inserts the durable `NotificationLog(QUEUED)` row from the Phase 3 stub (relied
 * on by orders/service.ts's own integration tests), and additionally emits `notification/requested`
 * for `notify/dispatch` (Task 5) to pick up. The signature is unchanged from the Phase 3 stub.
 */
export async function requestNotification(input: RequestNotificationInput): Promise<void> {
  const parsed = notificationRequestedSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', 'Invalid notification request', { issues: parsed.error.issues });
  }
  const data = parsed.data;
  const missing = TEMPLATES[data.templateKey].vars.filter((v) => !(v in data.vars));
  if (missing.length > 0) {
    throw new AppError('VALIDATION_ERROR', `Missing template vars: ${missing.join(', ')}`, { missing });
  }

  const channel = data.channelOverride ?? (data.phone ? 'WHATSAPP' : 'EMAIL');
  const recipient = data.phone ?? data.email ?? '';
  try {
    await db.notificationLog.create({
      data: {
        userId: data.userId ?? null,
        templateKey: data.templateKey,
        channel,
        recipient,
        locale: data.locale,
        status: 'QUEUED',
        payload: data.vars,
        dedupeKey: data.dedupeKey,
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      logger.info('notification deduped', { dedupeKey: data.dedupeKey });
      return;
    }
    throw e;
  }

  // `id` = Inngest idempotency key: the same dedupeKey sent twice within 24h is deduplicated by Inngest too.
  await inngest.send({ name: 'notification/requested', data, id: data.dedupeKey });
}
