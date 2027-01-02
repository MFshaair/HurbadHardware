'use client';

import dynamic from 'next/dynamic';
import { useCompare } from './compare-store';

/**
 * `framer-motion` (Task 19/24, 01-product-spec.md §6's 180 kB budget) was still loading on every
 * single page despite the `next/dynamic` wrapper below: an unconditional `dynamic()` rendered from
 * a Server Component (the shop layout, here) is still reached during SSR and needs its chunk for
 * immediate hydration, the same real pitfall already found and fixed for `FilterSheet` (Phase 6
 * follow-up) — confirmed again here by curling the real HTML response and finding a genuine
 * `<script async src=".../227-*.js">` tag referencing the framer-motion/Accordion shared chunk on
 * every page, and Lighthouse's `unused-javascript` audit flagging ~46 kB of it as 88% unused
 * (Phase 7 Task 13's measure-fix loop). Reading `useCompare()` here — a plain `useSyncExternalStore`
 * hook with no heavy dependency of its own — lets the chunk stay un-imported entirely until a
 * visitor has actually added something to compare, rather than only gating its visual output.
 */
const CompareDrawerImpl = dynamic(() => import('./compare-drawer-impl').then((m) => m.CompareDrawer));

export function CompareDrawer() {
  const { entries } = useCompare();
  if (entries.length === 0) return null;
  return <CompareDrawerImpl />;
}
