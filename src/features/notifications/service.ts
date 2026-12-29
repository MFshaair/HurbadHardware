import {
  Prisma,
  type Locale,
  type NotificationChannel,
  type NotificationStatus,
  type NotificationTemplateKey,
} from '@prisma/client';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { inngest } from '@/lib/inngest/client';
import { notificationRequestedSchema, type NotificationRequestedData } from '@/lib/inngest/events';
import { AppError } from '@/lib/errors';
import { getMessageChannel, storage } from '@/lib/providers';
import { getOrderByNumber } from '@/features/orders/service';
import { EMAIL_EXCLUDED, EMAIL_ONLY, TEMPLATES } from './templates';

export type RequestNotificationInput = NotificationRequestedData;
export type DispatchInput = NotificationRequestedData;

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

export interface Recipient {
  userId: string | null;
  phone: string | null;
  email: string | null;
  locale: Locale;
  whatsappOptIn: boolean;
  smsOptIn: boolean;
  emailOptIn: boolean;
  preferredChannel: NotificationChannel;
}

/**
 * Recipient resolution order: explicit user → order snapshot (guests) → bare phone/email on the event.
 * A bare phone/email recipient is treated as opted-in for the channel it supplies (they gave us that
 * contact for this purpose); WhatsApp for a guest requires the order's snapshotted consent (06 §6).
 */
export async function resolveRecipient(input: DispatchInput): Promise<Recipient> {
  if (input.userId) {
    const u = await db.user.findUnique({
      where: { id: input.userId },
      select: {
        id: true,
        phone: true,
        email: true,
        locale: true,
        whatsappOptIn: true,
        smsOptIn: true,
        emailOptIn: true,
        preferredChannel: true,
      },
    });
    if (u) {
      return {
        userId: u.id,
        phone: input.phone ?? u.phone,
        email: input.email ?? u.email,
        // input.locale is required by notificationRequestedSchema; u.locale is never reached.
        locale: input.locale,
        whatsappOptIn: u.whatsappOptIn,
        smsOptIn: u.smsOptIn,
        emailOptIn: u.emailOptIn,
        preferredChannel: u.preferredChannel,
      };
    }
  }
  if (input.orderId) {
    const o = await db.order.findUnique({
      where: { id: input.orderId },
      select: { userId: true, contactPhone: true, contactEmail: true, locale: true, whatsappOptIn: true },
    });
    if (o && !o.userId) {
      return {
        userId: null,
        phone: input.phone ?? o.contactPhone,
        email: input.email ?? o.contactEmail,
        locale: input.locale,
        whatsappOptIn: o.whatsappOptIn,
        smsOptIn: true,
        emailOptIn: true,
        preferredChannel: o.whatsappOptIn ? 'WHATSAPP' : 'SMS',
      };
    }
  }
  return {
    userId: null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    locale: input.locale,
    whatsappOptIn: Boolean(input.phone),
    smsOptIn: Boolean(input.phone),
    emailOptIn: Boolean(input.email),
    preferredChannel: input.phone ? 'WHATSAPP' : 'EMAIL',
  };
}

const DEFAULT_ORDER: readonly NotificationChannel[] = ['WHATSAPP', 'SMS', 'EMAIL'];

export function buildChannelChain(
  recipient: Pick<Recipient, 'phone' | 'email' | 'whatsappOptIn' | 'smsOptIn' | 'emailOptIn'>,
  templateKey: NotificationTemplateKey,
  preferred: NotificationChannel,
  channelOverride?: NotificationChannel,
): NotificationChannel[] {
  const can = (c: NotificationChannel): boolean => {
    switch (c) {
      case 'WHATSAPP':
        return (
          Boolean(recipient.phone) && recipient.whatsappOptIn && TEMPLATES[templateKey].whatsapp !== null
        );
      case 'SMS':
        return Boolean(recipient.phone) && recipient.smsOptIn;
      case 'EMAIL':
        return Boolean(recipient.email) && recipient.emailOptIn && TEMPLATES[templateKey].email !== null;
    }
  };
  if (channelOverride) return can(channelOverride) ? [channelOverride] : [];
  if (EMAIL_ONLY.has(templateKey)) return can('EMAIL') ? ['EMAIL'] : [];
  const ordered = [preferred, ...DEFAULT_ORDER].filter((c, i, arr) => arr.indexOf(c) === i);
  return ordered.filter((c) => !(c === 'EMAIL' && EMAIL_EXCLUDED.has(templateKey))).filter(can);
}

/**
 * Renders and sends one notification through the channel chain of 06 §2 and records exactly one
 * NotificationLog row keyed by dedupeKey. Safe to call twice: the unique dedupeKey short-circuits.
 *
 * Invoice-PDF attachment (06 §2's paid ORDER_CONFIRMED email) only fires when `input.orderId` is
 * set — the `orders-post-payment` job's ORDER_CONFIRMED push carries it; the synchronous one
 * inside orders/service.ts's `transition()` does not (flagged to the sibling/supervisor as a
 * one-line follow-up, not changed here since that file is their active Phase 3 scope).
 */
export async function dispatch(
  input: DispatchInput,
): Promise<{ status: NotificationStatus; channel: NotificationChannel | null }> {
  const existing = await db.notificationLog.findUnique({
    where: { dedupeKey: input.dedupeKey },
    select: { status: true, channel: true },
  });
  if (existing && existing.status !== 'QUEUED') return { status: existing.status, channel: existing.channel };

  const recipient = await resolveRecipient(input);
  const locale = input.locale;
  const chain = buildChannelChain(
    recipient,
    input.templateKey,
    recipient.preferredChannel,
    input.channelOverride,
  );

  const upsert = async (data: {
    channel: NotificationChannel;
    recipient: string;
    status: NotificationStatus;
    providerMessageId?: string | null;
    error?: string | null;
    sentAt?: Date | null;
  }) => {
    await db.notificationLog.upsert({
      where: { dedupeKey: input.dedupeKey },
      create: {
        dedupeKey: input.dedupeKey,
        userId: recipient.userId,
        templateKey: input.templateKey,
        locale,
        payload: input.vars,
        ...data,
      },
      update: data,
    });
  };

  if (chain.length === 0) {
    logger.warn('no notification channel available', {
      templateKey: input.templateKey,
      dedupeKey: input.dedupeKey,
    });
    await upsert({
      channel: recipient.email ? 'EMAIL' : 'SMS',
      recipient: recipient.email ?? recipient.phone ?? '',
      status: 'SKIPPED',
    });
    return { status: 'SKIPPED', channel: null };
  }

  let lastChannel: NotificationChannel | undefined;
  let lastError = '';

  for (const channel of chain) {
    const to = addressFor(channel, recipient);
    const attachments =
      channel === 'EMAIL' && input.templateKey === 'ORDER_CONFIRMED' && input.orderId
        ? await invoiceAttachment(input.orderId).then((a) => (a ? [a] : undefined))
        : undefined;
    const result = await getMessageChannel(channel).send({
      to,
      locale,
      templateKey: input.templateKey,
      vars: input.vars,
      dedupeKey: input.dedupeKey,
      channel,
      ...(attachments ? { attachments } : {}),
    });
    if (result.status === 'SENT') {
      await upsert({
        channel,
        recipient: to,
        status: 'SENT',
        providerMessageId: result.providerMessageId ?? null,
        error: null,
        sentAt: new Date(),
      });
      return { status: 'SENT', channel };
    }
    lastChannel = channel;
    lastError = result.error ?? 'send failed';
    logger.warn('notification channel failed, trying next', {
      channel,
      templateKey: input.templateKey,
      dedupeKey: input.dedupeKey,
      error: lastError,
    });
  }

  if (lastChannel === undefined) {
    // Unreachable: chain.length === 0 already returned above, so the loop ran at least once.
    return { status: 'FAILED', channel: null };
  }
  const to = addressFor(lastChannel, recipient);
  await upsert({ channel: lastChannel, recipient: to, status: 'FAILED', error: lastError });
  logger.error('all notification channels failed', {
    templateKey: input.templateKey,
    dedupeKey: input.dedupeKey,
  });
  return { status: 'FAILED', channel: lastChannel };
}

function addressFor(channel: NotificationChannel, recipient: Pick<Recipient, 'phone' | 'email'>): string {
  return (channel === 'EMAIL' ? recipient.email : recipient.phone) ?? '';
}

/**
 * 06 §2: the paid ORDER_CONFIRMED email gets the order's invoice PDF attached. Reuses the same
 * cache-or-render logic as GET /api/invoices/[orderId] (Phase 3 Task 28): a paid order's PDF is
 * cached under Order.invoiceKey and re-served from storage; an unpaid order has nothing to attach.
 */
async function invoiceAttachment(orderId: string): Promise<{ filename: string; content: Buffer } | null> {
  const head = await db.order.findUnique({
    where: { id: orderId },
    select: { id: true, orderNumber: true, invoiceKey: true, paidAt: true, locale: true },
  });
  if (!head?.paidAt) return null;
  const filename = `${head.orderNumber}.pdf`;
  const key = `invoices/${filename}`;

  if (head.invoiceKey !== null) {
    try {
      return { filename, content: await storage.get(head.invoiceKey) };
    } catch (e) {
      logger.warn('cached invoice missing for email attachment, re-rendering', {
        orderId,
        key: head.invoiceKey,
        err: e,
      });
    }
  }

  const aggregate = await getOrderByNumber(head.orderNumber);
  if (!aggregate) return null;
  const rows = await db.setting.findMany({
    where: { key: { in: ['store.name', 'store.supportWhatsapp', 'store.supportEmail'] } },
  });
  const setting = (k: string, fallback: string): string => {
    const value = rows.find((r) => r.key === k)?.value;
    return typeof value === 'string' ? value : fallback;
  };
  const { renderInvoicePdf } = await import('@/features/orders/invoice');
  const content = await renderInvoicePdf({
    order: aggregate,
    store: {
      name: setting('store.name', 'Hurbad Hardware'),
      whatsapp: setting('store.supportWhatsapp', ''),
      email: setting('store.supportEmail', ''),
    },
    locale: aggregate.locale,
  });
  await storage.put(key, content, 'application/pdf');
  await db.order.update({ where: { id: head.id }, data: { invoiceKey: key } });
  return { filename, content };
}
