import { describe, it, expect, vi, beforeEach } from 'vitest';

const { dispatch } = vi.hoisted(() => ({
  dispatch: vi.fn().mockResolvedValue({ status: 'SENT', channel: 'WHATSAPP' }),
}));
vi.mock('@/features/notifications/service', () => ({ dispatch }));

import { notifyDispatchHandler } from '@/lib/inngest/functions/notify-dispatch';
import { makeStep } from '../../../fakes/fake-inngest-step';

describe('notify/dispatch handler', () => {
  beforeEach(() => dispatch.mockClear());

  it('runs dispatch in one named step and returns its result', async () => {
    const step = makeStep();
    const data = {
      templateKey: 'ORDER_CONFIRMED' as const,
      userId: 'u1',
      locale: 'en' as const,
      vars: {},
      dedupeKey: 'ORDER_CONFIRMED:o1',
    };
    const out = await notifyDispatchHandler({ event: { data }, step });
    expect(dispatch).toHaveBeenCalledWith(data);
    expect(step.ran('dispatch')).toBe(true);
    expect(out).toEqual({ status: 'SENT', channel: 'WHATSAPP' });
  });
});
