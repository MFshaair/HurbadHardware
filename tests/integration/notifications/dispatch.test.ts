import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createUser, createOrder } from '../../fixtures/factories';
import { fakeMessages, resetFakeMessages, failNextSend } from '../../fakes/fake-channel';
import { dispatch, buildChannelChain, resolveRecipient } from '@/features/notifications/service';

const vars = {
  orderNumber: 'HH-260910-ABCDE',
  name: 'Cabdi',
  total: '$10.00',
  trackUrl: 'https://hurbad.example/en/track',
};

describe('buildChannelChain', () => {
  const base = {
    userId: 'u1',
    phone: '+252612345678',
    email: 'a@b.co',
    locale: 'en' as const,
    whatsappOptIn: true,
    smsOptIn: true,
    emailOptIn: true,
  };

  it('starts with the preferred channel then WHATSAPP, SMS, EMAIL de-duplicated', () => {
    expect(buildChannelChain(base, 'ORDER_CONFIRMED', 'SMS')).toEqual(['SMS', 'WHATSAPP', 'EMAIL']);
    expect(buildChannelChain(base, 'ORDER_CONFIRMED', 'WHATSAPP')).toEqual(['WHATSAPP', 'SMS', 'EMAIL']);
  });

  it('filters channels the recipient has not opted into or cannot receive', () => {
    expect(buildChannelChain({ ...base, whatsappOptIn: false }, 'ORDER_CONFIRMED', 'WHATSAPP')).toEqual([
      'SMS',
      'EMAIL',
    ]);
    expect(buildChannelChain({ ...base, phone: null }, 'ORDER_CONFIRMED', 'WHATSAPP')).toEqual(['EMAIL']);
    expect(buildChannelChain({ ...base, emailOptIn: false }, 'ORDER_CONFIRMED', 'EMAIL')).toEqual([
      'WHATSAPP',
      'SMS',
    ]);
    expect(
      buildChannelChain({ ...base, phone: null, emailOptIn: false }, 'ORDER_CONFIRMED', 'WHATSAPP'),
    ).toEqual([]);
  });

  it('honours the email-only and email-excluded template rules (06 §2)', () => {
    expect(buildChannelChain(base, 'MAGIC_LINK', 'WHATSAPP')).toEqual(['EMAIL']);
    expect(buildChannelChain(base, 'OTP', 'EMAIL')).toEqual(['WHATSAPP', 'SMS']);
  });

  it('collapses to the override channel only', () => {
    expect(buildChannelChain(base, 'OTP', 'EMAIL', 'SMS')).toEqual(['SMS']);
    expect(buildChannelChain({ ...base, phone: null }, 'OTP', 'EMAIL', 'SMS')).toEqual([]);
  });

  it('requires whatsappOptIn for MARKETING templates and never SMS-es them without smsOptIn', () => {
    expect(
      buildChannelChain({ ...base, whatsappOptIn: false, smsOptIn: false }, 'CART_ABANDONED', 'WHATSAPP'),
    ).toEqual(['EMAIL']);
  });
});

describe('dispatch', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakeMessages();
  });

  it('sends on the first available channel and writes a SENT log', async () => {
    const user = await createUser({
      phone: '+252612345678',
      email: 'cabdi@example.com',
      whatsappOptIn: true,
      preferredChannel: 'WHATSAPP',
      locale: 'so',
    });
    const res = await dispatch({
      templateKey: 'ORDER_CONFIRMED',
      userId: user.id,
      locale: 'so',
      vars,
      dedupeKey: 'ORDER_CONFIRMED:o1',
    });
    expect(res).toEqual({ status: 'SENT', channel: 'WHATSAPP' });
    expect(fakeMessages()).toHaveLength(1);
    expect(fakeMessages()[0]).toMatchObject({
      channel: 'WHATSAPP',
      to: '+252612345678',
      templateKey: 'ORDER_CONFIRMED',
      locale: 'so',
    });
    const log = await db.notificationLog.findUniqueOrThrow({ where: { dedupeKey: 'ORDER_CONFIRMED:o1' } });
    expect(log).toMatchObject({
      status: 'SENT',
      channel: 'WHATSAPP',
      recipient: '+252612345678',
      userId: user.id,
    });
    expect(log.sentAt).not.toBeNull();
  });

  it('falls through to the next channel when the first fails', async () => {
    const user = await createUser({
      phone: '+252612345678',
      email: 'cabdi@example.com',
      whatsappOptIn: true,
      preferredChannel: 'WHATSAPP',
    });
    failNextSend('WHATSAPP');
    const res = await dispatch({
      templateKey: 'ORDER_CONFIRMED',
      userId: user.id,
      locale: 'en',
      vars,
      dedupeKey: 'ORDER_CONFIRMED:o2',
    });
    expect(res).toEqual({ status: 'SENT', channel: 'SMS' });
    const log = await db.notificationLog.findUniqueOrThrow({ where: { dedupeKey: 'ORDER_CONFIRMED:o2' } });
    expect(log.channel).toBe('SMS');
  });

  it('records FAILED for the last attempt when every channel fails', async () => {
    const user = await createUser({
      phone: '+252612345678',
      email: 'cabdi@example.com',
      whatsappOptIn: true,
    });
    failNextSend('WHATSAPP');
    failNextSend('SMS');
    failNextSend('EMAIL');
    const res = await dispatch({
      templateKey: 'ORDER_CONFIRMED',
      userId: user.id,
      locale: 'en',
      vars,
      dedupeKey: 'ORDER_CONFIRMED:o3',
    });
    expect(res.status).toBe('FAILED');
    const log = await db.notificationLog.findUniqueOrThrow({ where: { dedupeKey: 'ORDER_CONFIRMED:o3' } });
    expect(log).toMatchObject({ status: 'FAILED', channel: 'EMAIL' });
    expect(log.error).toBeTruthy();
  });

  it('writes SKIPPED when no channel is available', async () => {
    const user = await createUser({
      phone: null,
      email: null,
      whatsappOptIn: false,
      smsOptIn: false,
      emailOptIn: false,
    });
    const res = await dispatch({
      templateKey: 'ORDER_CONFIRMED',
      userId: user.id,
      locale: 'en',
      vars,
      dedupeKey: 'ORDER_CONFIRMED:o4',
    });
    expect(res).toEqual({ status: 'SKIPPED', channel: null });
    expect(
      await db.notificationLog.findUniqueOrThrow({ where: { dedupeKey: 'ORDER_CONFIRMED:o4' } }),
    ).toMatchObject({ status: 'SKIPPED' });
    expect(fakeMessages()).toHaveLength(0);
  });

  it('is at-most-once per dedupeKey', async () => {
    const user = await createUser({ phone: '+252612345678', whatsappOptIn: true });
    const input = {
      templateKey: 'ORDER_CONFIRMED' as const,
      userId: user.id,
      locale: 'en' as const,
      vars,
      dedupeKey: 'ORDER_CONFIRMED:o5',
    };
    await dispatch(input);
    await dispatch(input);
    expect(fakeMessages()).toHaveLength(1);
    expect(await db.notificationLog.count()).toBe(1);
  });

  it('attaches the invoice PDF to a paid ORDER_CONFIRMED email, not to an unpaid one (06 §2)', async () => {
    const user = await createUser({
      phone: null,
      email: 'cabdi@example.com',
      emailOptIn: true,
      preferredChannel: 'EMAIL',
    });
    const paid = await createOrder({ status: 'CONFIRMED', userId: user.id, paidAt: new Date() });
    await dispatch({
      templateKey: 'ORDER_CONFIRMED',
      userId: user.id,
      orderId: paid.id,
      locale: 'en',
      vars,
      dedupeKey: `ORDER_CONFIRMED:${paid.id}`,
    });
    expect(fakeMessages()[0]).toMatchObject({
      channel: 'EMAIL',
      attachments: [{ filename: `${paid.orderNumber}.pdf` }],
    });
    expect(
      await db.order.findUniqueOrThrow({ where: { id: paid.id }, select: { invoiceKey: true } }),
    ).toMatchObject({ invoiceKey: `invoices/${paid.orderNumber}.pdf` });

    resetFakeMessages();
    const unpaid = await createOrder({ status: 'PENDING_PAYMENT', userId: user.id, paidAt: null });
    await dispatch({
      templateKey: 'ORDER_CONFIRMED',
      userId: user.id,
      orderId: unpaid.id,
      locale: 'en',
      vars,
      dedupeKey: `ORDER_CONFIRMED:${unpaid.id}`,
    });
    expect(fakeMessages()[0]).not.toHaveProperty('attachments');
  });

  it('treats a guest order recipient as WhatsApp opted-in when Order.whatsappOptIn is true (06 §6)', async () => {
    const order = await createOrder({
      status: 'CONFIRMED',
      userId: null,
      contactPhone: '+252615550000',
      contactEmail: null,
      whatsappOptIn: true,
    });
    const r = await resolveRecipient({
      templateKey: 'ORDER_CONFIRMED',
      orderId: order.id,
      locale: 'en',
      vars,
      dedupeKey: 'k',
    });
    expect(r).toMatchObject({ phone: '+252615550000', whatsappOptIn: true, userId: null });
  });
});
