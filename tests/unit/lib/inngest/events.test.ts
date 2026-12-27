import { describe, it, expect } from 'vitest';
import { EVENT_NAMES, notificationRequestedSchema } from '@/lib/inngest/events';

describe('inngest events', () => {
  it('declares every event named in 02-architecture §11 and 05/09, plus order/cancelled (already emitted by orders/service.ts)', () => {
    expect(EVENT_NAMES).toEqual([
      'notification/requested',
      'order/paid',
      'order/confirmed',
      'order/delivered',
      'order/cancelled',
      'inventory/restocked',
      'currency/refresh-requested',
    ]);
  });

  it('validates a notification/requested payload', () => {
    const parsed = notificationRequestedSchema.safeParse({
      templateKey: 'ORDER_CONFIRMED',
      userId: 'u1',
      locale: 'en',
      vars: { orderNumber: 'HH-260910-ABCDE', name: 'Ali', total: '$10.00', trackUrl: 'https://x' },
      dedupeKey: 'ORDER_CONFIRMED:o1',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects an unknown templateKey', () => {
    const parsed = notificationRequestedSchema.safeParse({
      templateKey: 'NOPE',
      locale: 'en',
      vars: {},
      dedupeKey: 'x',
    });
    expect(parsed.success).toBe(false);
  });
});
