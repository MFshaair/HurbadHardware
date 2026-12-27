import { describe, it, expect, vi, beforeEach } from 'vitest';

const messagesCreate = vi.fn();
vi.mock('twilio', () => ({
  default: vi.fn(() => ({ messages: { create: messagesCreate } })),
}));

const emailsSend = vi.fn();
vi.mock('resend', () => ({ Resend: vi.fn(() => ({ emails: { send: emailsSend } })) }));

vi.mock('@/lib/env', () => ({
  env: {
    PROVIDER_MODE: 'live',
    APP_ENV: 'test',
    NEXT_PUBLIC_APP_URL: 'https://hurbad.example',
    TWILIO_ACCOUNT_SID: 'AC1',
    TWILIO_AUTH_TOKEN: 'tok',
    TWILIO_WHATSAPP_FROM: '+14155550100',
    TWILIO_MESSAGING_SERVICE_SID: 'MG1',
    RESEND_API_KEY: 're_1',
    EMAIL_FROM: 'Hurbad Hardware <orders@hurbad.example>',
    SUPPORT_EMAIL: 'support@hurbad.example',
  },
}));

import { TwilioWhatsAppChannel, TwilioSmsChannel } from '@/features/notifications/channels';
import { ResendEmailChannel, sendPlainEmail } from '@/features/notifications/channels/email';

const base = {
  // ports.ts's OutboundMessage.channel is required (otp.ts sets it, and the OTP test asserts on
  // it); the channel classes below never read msg.channel themselves (they use `this.channel`),
  // so this value is only here to satisfy the type.
  channel: 'WHATSAPP' as const,
  to: '+252612345678',
  locale: 'so' as const,
  templateKey: 'ORDER_CONFIRMED' as const,
  vars: { orderNumber: 'HH-1', name: 'Cabdi', total: '$10.00', trackUrl: 'https://hurbad.example/so/track' },
  dedupeKey: 'ORDER_CONFIRMED:o1',
};

describe('TwilioWhatsAppChannel', () => {
  beforeEach(() => {
    messagesCreate.mockReset();
    process.env.TWILIO_TPL_ORDER_CONFIRMED = JSON.stringify({ en: 'HXen', so: 'HXso' });
  });

  it('sends the locale content template with positional variables and a status callback', async () => {
    messagesCreate.mockResolvedValue({ sid: 'SM1' });
    const res = await new TwilioWhatsAppChannel().send(base);
    expect(messagesCreate).toHaveBeenCalledWith({
      from: 'whatsapp:+14155550100',
      to: 'whatsapp:+252612345678',
      contentSid: 'HXso',
      contentVariables: JSON.stringify({
        '1': 'HH-1',
        '2': 'Cabdi',
        '3': '$10.00',
        '4': 'https://hurbad.example/so/track',
      }),
      statusCallback: 'https://hurbad.example/api/webhooks/twilio',
    });
    expect(res).toEqual({ status: 'SENT', providerMessageId: 'SM1' });
  });

  it('fails non-retryably when the template has no content SID', async () => {
    process.env.TWILIO_TPL_ORDER_CONFIRMED = '{}';
    const res = await new TwilioWhatsAppChannel().send(base);
    expect(res).toMatchObject({ status: 'FAILED', retryable: false });
    expect(messagesCreate).not.toHaveBeenCalled();
  });

  it('maps 21211 / 63003 to a non-retryable failure and 20429 to a retryable one', async () => {
    messagesCreate.mockRejectedValueOnce(Object.assign(new Error('bad number'), { code: 21211 }));
    expect(await new TwilioWhatsAppChannel().send(base)).toMatchObject({
      status: 'FAILED',
      retryable: false,
    });
    messagesCreate.mockRejectedValueOnce(Object.assign(new Error('too many'), { code: 20429 }));
    expect(await new TwilioWhatsAppChannel().send(base)).toMatchObject({ status: 'FAILED', retryable: true });
  });
});

describe('TwilioSmsChannel', () => {
  beforeEach(() => messagesCreate.mockReset());

  it('sends the rendered SMS body through the messaging service', async () => {
    messagesCreate.mockResolvedValue({ sid: 'SM2' });
    const res = await new TwilioSmsChannel().send(base);
    const call = messagesCreate.mock.calls[0]![0] as {
      messagingServiceSid: string;
      to: string;
      body: string;
      statusCallback: string;
    };
    expect(call.messagingServiceSid).toBe('MG1');
    expect(call.to).toBe('+252612345678');
    expect(call.body).toContain('HH-1');
    // messages/so.json's sms.ORDER_CONFIRMED (Task 2, already committed) has lowercase
    // "mahadsanid" mid-sentence, not the plan's assumed capitalised leading word.
    expect(call.body).toContain('mahadsanid');
    expect(call.statusCallback).toBe('https://hurbad.example/api/webhooks/twilio');
    expect(res).toEqual({ status: 'SENT', providerMessageId: 'SM2' });
  });
});

describe('ResendEmailChannel', () => {
  beforeEach(() => emailsSend.mockReset());

  it('sends the React template with the localised subject and the dedupe header', async () => {
    emailsSend.mockResolvedValue({ data: { id: 'em_1' }, error: null });
    const res = await new ResendEmailChannel().send({ ...base, to: 'cabdi@example.com' });
    const call = emailsSend.mock.calls[0]![0] as {
      from: string;
      to: string;
      subject: string;
      headers: Record<string, string>;
      react: unknown;
    };
    expect(call.from).toBe('Hurbad Hardware <orders@hurbad.example>');
    expect(call.to).toBe('cabdi@example.com');
    expect(call.subject).toBe('Dalabka HH-1 waa la xaqiijiyay');
    expect(call.headers).toEqual({ 'X-Entity-Ref-ID': 'ORDER_CONFIRMED:o1' });
    expect(call.react).toBeTruthy();
    expect(res).toEqual({ status: 'SENT', providerMessageId: 'em_1' });
  });

  it('returns SKIPPED-shaped FAILED (non-retryable) when the template has no email component', async () => {
    const res = await new ResendEmailChannel().send({
      ...base,
      templateKey: 'OTP',
      vars: { code: '1' },
      to: 'a@b.co',
    });
    expect(res).toMatchObject({ status: 'FAILED', retryable: false });
    expect(emailsSend).not.toHaveBeenCalled();
  });

  it('attaches the invoice when one is supplied', async () => {
    emailsSend.mockResolvedValue({ data: { id: 'em_2' }, error: null });
    await new ResendEmailChannel().send({
      ...base,
      to: 'a@b.co',
      attachments: [{ filename: 'HH-1.pdf', content: Buffer.from('%PDF') }],
    });
    const call = emailsSend.mock.calls[0]![0] as { attachments?: { filename: string; content: Buffer }[] };
    expect(call.attachments?.[0]?.filename).toBe('HH-1.pdf');
  });

  it('sendPlainEmail posts a text-only message', async () => {
    emailsSend.mockResolvedValue({ data: { id: 'em_3' }, error: null });
    await sendPlainEmail('a@b.co', 'Hello', 'Body text');
    expect(emailsSend).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'a@b.co', subject: 'Hello', text: 'Body text' }),
    );
  });
});
