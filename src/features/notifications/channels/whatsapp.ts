import Twilio from 'twilio';
import type { NotificationChannel } from '@prisma/client';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import type { MessageChannel, OutboundMessage, SendResult } from '../ports';
import { whatsappContentSid, whatsappVariables } from '../templates';

/** Twilio error codes that mean "this recipient/message will never work" — do not retry, fall through the chain. */
export const NON_RETRYABLE_TWILIO_CODES: ReadonlySet<number> = new Set([
  21211, // invalid 'To' number
  21408, // permission to send to this region not enabled
  21610, // recipient unsubscribed (STOP)
  63003, // channel could not find the To address
  63016, // free-form message outside the 24 h window (cannot happen: we only send templates)
  63024, // invalid message / template mismatch
]);

let client: ReturnType<typeof Twilio> | null = null;
function twilio() {
  client ??= Twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
  return client;
}

export function statusCallbackUrl(): string {
  return `${env.NEXT_PUBLIC_APP_URL}/api/webhooks/twilio`;
}

export function twilioFailure(err: unknown): SendResult {
  const code = typeof err === 'object' && err !== null && 'code' in err ? Number(err.code) : NaN;
  const message = err instanceof Error ? err.message : String(err);
  return {
    status: 'FAILED',
    error: `${Number.isNaN(code) ? '' : `${code} `}${message}`.trim(),
    retryable: !NON_RETRYABLE_TWILIO_CODES.has(code),
  };
}

export class TwilioWhatsAppChannel implements MessageChannel {
  readonly channel: NotificationChannel = 'WHATSAPP';

  async send(msg: OutboundMessage): Promise<SendResult> {
    const contentSid = whatsappContentSid(msg.templateKey, msg.locale);
    if (!contentSid) {
      logger.warn('no WhatsApp content SID configured', { templateKey: msg.templateKey, locale: msg.locale });
      return { status: 'FAILED', error: 'NO_CONTENT_SID', retryable: false };
    }
    try {
      const res = await twilio().messages.create({
        from: `whatsapp:${env.TWILIO_WHATSAPP_FROM}`,
        to: `whatsapp:${msg.to}`,
        contentSid,
        contentVariables: JSON.stringify(whatsappVariables(msg.templateKey, msg.vars)),
        statusCallback: statusCallbackUrl(),
      });
      return { status: 'SENT', providerMessageId: res.sid };
    } catch (err) {
      return twilioFailure(err);
    }
  }
}
