import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { requestNotification } from '@/features/notifications';

describe('requestNotification', () => {
  beforeEach(truncateAll);

  it('inserts one QUEUED NotificationLog row with the dedupeKey', async () => {
    await requestNotification({
      templateKey: 'ORDER_CONFIRMED',
      phone: '+252612345678',
      locale: 'so',
      vars: { orderNumber: 'HH-260910-ABCDE', name: 'Cali', total: '$10.00', trackUrl: 'https://x/t' },
      dedupeKey: 'ORDER_CONFIRMED:order_1',
    });
    const rows = await db.notificationLog.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      templateKey: 'ORDER_CONFIRMED',
      status: 'QUEUED',
      channel: 'WHATSAPP',
      recipient: '+252612345678',
      locale: 'so',
      dedupeKey: 'ORDER_CONFIRMED:order_1',
    });
  });

  it('is idempotent on dedupeKey', async () => {
    const input = {
      templateKey: 'ORDER_CONFIRMED' as const,
      email: 'a@b.co',
      locale: 'en' as const,
      vars: { orderNumber: 'HH-260910-FGHIJ', name: 'Amal', total: '$5.00', trackUrl: 'https://x/t2' },
      dedupeKey: 'ORDER_CONFIRMED:order_2',
    };
    await requestNotification(input);
    await requestNotification(input);
    expect(await db.notificationLog.count()).toBe(1);
    expect((await db.notificationLog.findFirstOrThrow()).channel).toBe('EMAIL');
  });
});
