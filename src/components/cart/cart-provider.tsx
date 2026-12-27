'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import type { Money } from '@/lib/money';
import { resetCartStore, setCartSummary } from './cart-store';

export function CartProvider({
  initial,
  children,
}: {
  initial: { itemCount: number; total: Money };
  children: ReactNode;
}) {
  const hydrated = useRef(false);
  if (!hydrated.current) {
    // Runs during the first client render so the badge never flashes zero.
    resetCartStore(initial);
    hydrated.current = true;
  }
  useEffect(() => {
    // Every subsequent RSC render (navigation, router.refresh()) re-syncs the store.
    setCartSummary(initial);
  }, [initial.itemCount, initial.total.amount, initial.total.currency]);

  return <>{children}</>;
}
