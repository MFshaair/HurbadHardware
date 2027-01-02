import dynamic from 'next/dynamic';

/**
 * `framer-motion` (~11 kB gzipped of its own — Task 19/24, 01-product-spec.md §6's 180 kB
 * budget) was loading unconditionally on every single page via the shop layout's always-mounted
 * `<CompareDrawer />`, even though its own render returns nothing at all until the visitor has
 * actually added something to compare — the overwhelming majority of page loads. Splitting it
 * into its own lazily-fetched chunk keeps that cost off the initial bundle for everyone who never
 * uses compare, while `ssr: true` (the default) still lets it render correctly once a visitor
 * does add an item, same as the product page's gallery and reviews/questions tabs already do.
 */
export const CompareDrawer = dynamic(() => import('./compare-drawer-impl').then((m) => m.CompareDrawer));
