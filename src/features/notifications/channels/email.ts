import * as React from 'react';
import { Resend } from 'resend';
import type { NotificationChannel } from '@prisma/client';
import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import type { MessageChannel, OutboundMessage, SendResult } from '../ports';
import { TEMPLATES } from '../templates';

let client: Resend | null = null;
function resend(): Resend {
  client ??= new Resend(env.RESEND_API_KEY);
  return client;
}

export class ResendEmailChannel implements MessageChannel {
  readonly channel: NotificationChannel = 'EMAIL';

  async send(msg: OutboundMessage): Promise<SendResult> {
    const def = TEMPLATES[msg.templateKey].email;
    if (!def) return { status: 'FAILED', error: 'NO_EMAIL_TEMPLATE', retryable: false };
    try {
      const { data, error } = await resend().emails.send({
        from: env.EMAIL_FROM,
        to: msg.to,
        subject: def.subject(msg.vars, msg.locale),
        react: React.createElement(def.component, { ...msg.vars, locale: msg.locale }),
        headers: { 'X-Entity-Ref-ID': msg.dedupeKey },
        ...(msg.attachments?.length ? { attachments: msg.attachments } : {}),
      });
      if (error) return { status: 'FAILED', error: error.message, retryable: true };
      return { status: 'SENT', providerMessageId: data.id };
    } catch (err) {
      return { status: 'FAILED', error: err instanceof Error ? err.message : String(err), retryable: true };
    }
  }
}

/**
 * Plain-text email with no React template (operational mails: exports, deletion confirmations,
 * and the contact form — M5 — which also passes `replyTo` so support can reply directly).
 */
export async function sendPlainEmail(
  to: string,
  subject: string,
  text: string,
  replyTo?: string,
): Promise<void> {
  // Same fake-mode bypass getMessageChannel() gives the templated system: no RESEND_API_KEY is
  // configured outside live mode, and this function (unlike ResendEmailChannel) isn't selected
  // through that factory, so it needs its own guard against actually hitting the network.
  if (env.PROVIDER_MODE === 'fake') {
    logger.info('fake sendPlainEmail', { to, subject });
    return;
  }
  const { error } = await resend().emails.send({
    from: env.EMAIL_FROM,
    to,
    subject,
    text,
    ...(replyTo ? { replyTo } : {}),
  });
  if (error) throw new AppError('INTERNAL', `Email send failed: ${error.message}`);
}
