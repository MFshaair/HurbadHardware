import { describe, it, expect, vi } from 'vitest';
const { runCartAbandonment } = vi.hoisted(() => ({
  runCartAbandonment: vi.fn().mockResolvedValue({ found: 2, sent: 2 }),
}));
vi.mock('@/features/cart/abandonment', () => ({ runCartAbandonment }));
import { cartAbandonmentHandler } from '@/lib/inngest/functions/cart-abandonment';
import { makeStep } from '../../../fakes/fake-inngest-step';

describe('cart/abandonment handler', () => {
  it('runs the sweep in one step', async () => {
    const step = makeStep();
    expect(await cartAbandonmentHandler({ step })).toEqual({ found: 2, sent: 2 });
    expect(step.ran('sweep')).toBe(true);
  });
});
