'use client';

import { useSyncExternalStore } from 'react';
import type { Money } from '@/lib/money';

export interface CartSummary {
  itemCount: number;
  total: Money;
  version: number;
}

let snapshot: CartSummary = { itemCount: 0, total: { amount: 0, currency: 'USD' }, version: 0 };
const listeners = new Set<() => void>();

function emit(next: CartSummary): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

export function getCartSummarySnapshot(): CartSummary {
  return snapshot;
}

export function subscribeCartSummary(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setCartSummary(next: { itemCount: number; total: Money }): void {
  if (
    snapshot.itemCount === next.itemCount &&
    snapshot.total.amount === next.total.amount &&
    snapshot.total.currency === next.total.currency
  ) {
    return;
  }
  emit({ itemCount: next.itemCount, total: next.total, version: snapshot.version + 1 });
}

/** Immediate badge feedback while the server action is in flight. */
export function bumpOptimistic(delta: number): void {
  emit({ ...snapshot, itemCount: Math.max(0, snapshot.itemCount + delta), version: snapshot.version + 1 });
}

/** Used by CartProvider on every RSC render and by tests. */
export function resetCartStore(initial: { itemCount: number; total: Money }): void {
  snapshot = { itemCount: initial.itemCount, total: initial.total, version: 0 };
  for (const listener of listeners) listener();
}

export function useCartSummary(): CartSummary {
  return useSyncExternalStore(subscribeCartSummary, getCartSummarySnapshot, getCartSummarySnapshot);
}
