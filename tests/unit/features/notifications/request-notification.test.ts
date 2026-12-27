import { describe, it, expect, vi, beforeEach } from 'vitest';

const { send } = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue({ ids: ['evt_1'] }) }));
vi.mock('@/lib/inngest/client', () => ({ inngest: { send } }));
const { create } = vi.hoisted(() => ({ create: vi.fn().mockResolvedValue({}) }));
vi.mock('@/lib/db', () => ({ db: { notificationLog: { create } } }));

import { requestNotification } from '@/features/notifications/service';

describe('requestNotification', () => {
  beforeEach(() => {
    send.mockClear();
    create.mockClear();
  });

  it('writes a QUEUED NotificationLog row and emits notification/requested with the validated payload', async () => {
    await requestNotification({
      templateKey: 'ORDER_SHIPPED',
      userId: 'u1',
      locale: 'so',
      vars: { orderNumber: 'HH-1', carrier: 'DHL', trackingNumber: 'T1', trackUrl: 'https://t' },
      dedupeKey: 'ORDER_SHIPPED:o1',
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        templateKey: 'ORDER_SHIPPED',
        channel: 'EMAIL',
        recipient: '',
        locale: 'so',
        status: 'QUEUED',
        payload: { orderNumber: 'HH-1', carrier: 'DHL', trackingNumber: 'T1', trackUrl: 'https://t' },
        dedupeKey: 'ORDER_SHIPPED:o1',
      },
    });
    expect(send).toHaveBeenCalledWith({
      name: 'notification/requested',
      data: {
        templateKey: 'ORDER_SHIPPED',
        userId: 'u1',
        locale: 'so',
        vars: { orderNumber: 'HH-1', carrier: 'DHL', trackingNumber: 'T1', trackUrl: 'https://t' },
        dedupeKey: 'ORDER_SHIPPED:o1',
      },
      id: 'ORDER_SHIPPED:o1',
    });
  });

  it('throws VALIDATION_ERROR when a required var is missing', async () => {
    await expect(
      requestNotification({
        templateKey: 'ORDER_SHIPPED',
        userId: 'u1',
        locale: 'en',
        vars: { orderNumber: 'x' },
        dedupeKey: 'k',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(create).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('is deduped when NotificationLog already has the dedupeKey (P2002) and does not emit twice', async () => {
    const { Prisma } = await import('@prisma/client');
    create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.3',
      }),
    );
    await requestNotification({
      templateKey: 'ORDER_SHIPPED',
      userId: 'u1',
      locale: 'en',
      vars: { orderNumber: 'HH-1', carrier: 'DHL', trackingNumber: 'T1', trackUrl: 'https://t' },
      dedupeKey: 'ORDER_SHIPPED:o1',
    });
    expect(send).not.toHaveBeenCalled();
  });
});
