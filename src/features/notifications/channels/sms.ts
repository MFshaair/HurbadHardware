import Twilio from 'twilio';
import type { NotificationChannel } from '@prisma/client';
import { env } from '@/lib/env';
import type { MessageChannel, OutboundMessage, SendResult } from '../ports';
import { TEMPLATES } from '../templates';
import { statusCallbackUrl, twilioFailure } from './whatsapp';

let client: ReturnType<typeof Twilio> | null = null;
function twilio() {
  client ??= Twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
  return client;
}

export class TwilioSmsChannel implements MessageChannel {
  readonly channel: NotificationChannel = 'SMS';

  async send(msg: OutboundMessage): Promise<SendResult> {
    const body = TEMPLATES[msg.templateKey].sms(msg.vars, msg.locale);
    try {
      const res = await twilio().messages.create({
        messagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID,
        to: msg.to,
        body,
        statusCallback: statusCallbackUrl(),
      });
      return { status: 'SENT', providerMessageId: res.sid };
    } catch (err) {
      return twilioFailure(err);
    }
  }
}
