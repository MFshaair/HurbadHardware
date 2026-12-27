import { describe, it, expect, beforeEach } from 'vitest';
import {
  bumpOptimistic,
  getCartSummarySnapshot,
  resetCartStore,
  setCartSummary,
  subscribeCartSummary,
} from '@/components/cart/cart-store';

const ZERO = { itemCount: 0, total: { amount: 0, currency: 'USD' as const } };

describe('cart store', () => {
  beforeEach(() => {
    resetCartStore(ZERO);
  });

  it('starts from the hydrated snapshot', () => {
    resetCartStore({ itemCount: 3, total: { amount: 1500, currency: 'KES' } });
    expect(getCartSummarySnapshot()).toMatchObject({
      itemCount: 3,
      total: { amount: 1500, currency: 'KES' },
    });
  });

  it('returns a referentially stable snapshot until something changes', () => {
    const a = getCartSummarySnapshot();
    expect(getCartSummarySnapshot()).toBe(a);
    setCartSummary({ itemCount: 1, total: { amount: 100, currency: 'USD' } });
    expect(getCartSummarySnapshot()).not.toBe(a);
  });

  it('notifies subscribers on change and stops after unsubscribe', () => {
    let calls = 0;
    const unsubscribe = subscribeCartSummary(() => {
      calls += 1;
    });
    setCartSummary({ itemCount: 2, total: { amount: 200, currency: 'USD' } });
    expect(calls).toBe(1);
    unsubscribe();
    setCartSummary({ itemCount: 3, total: { amount: 300, currency: 'USD' } });
    expect(calls).toBe(1);
  });

  it('does not notify when the value is unchanged', () => {
    let calls = 0;
    subscribeCartSummary(() => {
      calls += 1;
    });
    setCartSummary(ZERO);
    expect(calls).toBe(0);
  });

  it('bumpOptimistic adds to the count and never goes below zero', () => {
    bumpOptimistic(2);
    expect(getCartSummarySnapshot().itemCount).toBe(2);
    bumpOptimistic(-5);
    expect(getCartSummarySnapshot().itemCount).toBe(0);
  });

  it('a server snapshot overrides an optimistic bump', () => {
    bumpOptimistic(5);
    setCartSummary({ itemCount: 1, total: { amount: 100, currency: 'USD' } });
    expect(getCartSummarySnapshot().itemCount).toBe(1);
  });
});
