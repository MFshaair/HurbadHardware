import type { NotificationStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { dispatch } from './service';

/** WhatsApp delivery failures that are worth one SMS retry (06 §5). */
export const WHATSAPP_FALLBACK_ERROR_CODES: ReadonlySet<number> = new Set([63016, 63024]);
const FALLBACK_WINDOW_MS = 10 * 60_000;
const FALLBACK_SUFFIX = ':sms-fallback';

const TWILIO_STATUS: Record<string, NotificationStatus | undefined> = {
  queued: 'QUEUED',
  sent: 'SENT',
  delivered: 'DELIVERED',
  undelivered: 'FAILED',
  failed: 'FAILED',
};

export async function applyTwilioStatus(input: {
  messageSid: string;
  messageStatus: string;
  errorCode: number | null;
  now?: Date;
}): Promise<{ updated: boolean; smsFallback: boolean }> {
  const now = input.now ?? new Date();
  const log = await db.notificationLog.findFirst({ where: { providerMessageId: input.messageSid } });
  if (!log) {
    logger.info('twilio status for unknown message', { messageSid: input.messageSid });
    return { updated: false, smsFallback: false };
  }
  const status = TWILIO_STATUS[input.messageStatus];
  if (!status) return { updated: false, smsFallback: false };
  // Never downgrade a DELIVERED log.
  if (log.status === 'DELIVERED' && status !== 'DELIVERED') return { updated: false, smsFallback: false };

  await db.notificationLog.update({
    where: { id: log.id },
    data: {
      status,
      ...(status === 'DELIVERED' ? { deliveredAt: now } : {}),
      ...(status === 'FAILED'
        ? { error: `twilio ${input.messageStatus}${input.errorCode ? ` (${input.errorCode})` : ''}` }
        : {}),
    },
  });

  const eligible =
    status === 'FAILED' &&
    log.channel === 'WHATSAPP' &&
    input.errorCode !== null &&
    WHATSAPP_FALLBACK_ERROR_CODES.has(input.errorCode) &&
    log.sentAt !== null &&
    now.getTime() - log.sentAt.getTime() <= FALLBACK_WINDOW_MS &&
    log.dedupeKey !== null &&
    !log.dedupeKey.endsWith(FALLBACK_SUFFIX);
  if (!eligible) return { updated: true, smsFallback: false };

  const fallbackKey = `${log.dedupeKey}${FALLBACK_SUFFIX}`;
  if (await db.notificationLog.findUnique({ where: { dedupeKey: fallbackKey }, select: { id: true } })) {
    return { updated: true, smsFallback: false };
  }
  await dispatch({
    templateKey: log.templateKey,
    userId: log.userId ?? undefined,
    phone: log.recipient,
    locale: log.locale,
    vars: log.payload as Record<string, string | number>,
    dedupeKey: fallbackKey,
    channelOverride: 'SMS',
  });
  return { updated: true, smsFallback: true };
}

export async function applyResendEvent(input: {
  type: string;
  emailId: string;
}): Promise<{ updated: boolean }> {
  const log = await db.notificationLog.findFirst({ where: { providerMessageId: input.emailId } });
  if (!log) return { updated: false };
  const map: Record<string, NotificationStatus | undefined> = {
    'email.delivered': 'DELIVERED',
    'email.bounced': 'FAILED',
    'email.complained': 'FAILED',
  };
  const status = map[input.type];
  if (!status) return { updated: false };
  await db.notificationLog.update({
    where: { id: log.id },
    data: { status, ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : { error: input.type }) },
  });
  if ((input.type === 'email.bounced' || input.type === 'email.complained') && log.userId) {
    await db.user.update({ where: { id: log.userId }, data: { emailOptIn: false } });
  }
  return { updated: true };
}
