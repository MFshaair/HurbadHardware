import { beforeEach, describe, expect, it } from 'vitest';
import type { NotificationChannel } from '@prisma/client';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createUser } from '../../fixtures/factories';
import { fakeMessages, resetFakeMessages } from '../../fakes/fake-channel';
import { applyResendEvent, applyTwilioStatus } from '@/features/notifications/webhooks';

async function log(
  overrides: {
    channel?: NotificationChannel;
    recipient?: string;
    dedupeKey?: string;
    providerMessageId?: string;
    sentAt?: Date;
  } = {},
) {
  const user = await createUser({ phone: '+252612345678', email: 'a@b.co', whatsappOptIn: true });
  return db.notificationLog.create({
    data: {
      userId: user.id,
      templateKey: 'ORDER_SHIPPED',
      channel: 'WHATSAPP',
      recipient: '+252612345678',
      locale: 'en',
      status: 'SENT',
      providerMessageId: 'SM1',
      sentAt: new Date(),
      payload: { orderNumber: 'HH-1', carrier: 'DHL', trackingNumber: 'T1', trackUrl: 'https://x' },
      dedupeKey: 'ORDER_SHIPPED:o1',
      ...overrides,
    },
  });
}

describe('Twilio status webhook', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakeMessages();
  });

  it('marks the log DELIVERED and stamps deliveredAt', async () => {
    await log();
    const res = await applyTwilioStatus({ messageSid: 'SM1', messageStatus: 'delivered', errorCode: null });
    expect(res.updated).toBe(true);
    const row = await db.notificationLog.findFirstOrThrow();
    expect(row.status).toBe('DELIVERED');
    expect(row.deliveredAt).not.toBeNull();
  });

  it('ignores an unknown MessageSid', async () => {
    expect(
      await applyTwilioStatus({ messageSid: 'SMX', messageStatus: 'delivered', errorCode: null }),
    ).toEqual({
      updated: false,
      smsFallback: false,
    });
  });

  it('re-dispatches a failed WhatsApp message over SMS exactly once', async () => {
    await log();
    const res = await applyTwilioStatus({ messageSid: 'SM1', messageStatus: 'failed', errorCode: 63024 });
    expect(res).toEqual({ updated: true, smsFallback: true });
    expect(fakeMessages()).toHaveLength(1);
    expect(fakeMessages()[0]).toMatchObject({ channel: 'SMS', dedupeKey: 'ORDER_SHIPPED:o1:sms-fallback' });
    // second identical callback must not send again
    const again = await applyTwilioStatus({ messageSid: 'SM1', messageStatus: 'failed', errorCode: 63024 });
    expect(again.smsFallback).toBe(false);
    expect(fakeMessages()).toHaveLength(1);
  });

  it('does not fall back when the failure is older than 10 minutes', async () => {
    await log({ sentAt: new Date(Date.now() - 11 * 60_000) });
    const res = await applyTwilioStatus({
      messageSid: 'SM1',
      messageStatus: 'undelivered',
      errorCode: 63016,
    });
    expect(res.smsFallback).toBe(false);
    expect(fakeMessages()).toHaveLength(0);
  });

  it('does not fall back for a non-WhatsApp channel or an unlisted error code', async () => {
    await log({ channel: 'SMS', dedupeKey: 'ORDER_SHIPPED:o2', providerMessageId: 'SM2' });
    expect(
      (await applyTwilioStatus({ messageSid: 'SM2', messageStatus: 'failed', errorCode: 30003 })).smsFallback,
    ).toBe(false);
  });
});

describe('Resend webhook', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakeMessages();
  });

  it('marks delivered', async () => {
    await log({ channel: 'EMAIL', recipient: 'a@b.co', providerMessageId: 'em_1' });
    expect(await applyResendEvent({ type: 'email.delivered', emailId: 'em_1' })).toEqual({ updated: true });
    expect((await db.notificationLog.findFirstOrThrow()).status).toBe('DELIVERED');
  });

  it('marks bounced FAILED and turns off the user emailOptIn', async () => {
    const row = await log({ channel: 'EMAIL', recipient: 'a@b.co', providerMessageId: 'em_2' });
    await applyResendEvent({ type: 'email.bounced', emailId: 'em_2' });
    expect((await db.notificationLog.findFirstOrThrow()).status).toBe('FAILED');
    expect((await db.user.findUniqueOrThrow({ where: { id: row.userId! } })).emailOptIn).toBe(false);
  });

  it('marks complained FAILED and turns off emailOptIn', async () => {
    const row = await log({ channel: 'EMAIL', recipient: 'a@b.co', providerMessageId: 'em_3' });
    await applyResendEvent({ type: 'email.complained', emailId: 'em_3' });
    expect((await db.user.findUniqueOrThrow({ where: { id: row.userId! } })).emailOptIn).toBe(false);
  });
});
