import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findRoutesWithoutLoading } from '../../../scripts/check-loading';

function app(routes: { dir: string; files: string[] }[]): string {
  const root = mkdtempSync(join(tmpdir(), 'hh-app-'));
  for (const route of routes) {
    const dir = join(root, route.dir);
    mkdirSync(dir, { recursive: true });
    for (const f of route.files) writeFileSync(join(dir, f), 'export default function P() { return null; }');
  }
  return root;
}

describe('findRoutesWithoutLoading', () => {
  it('returns nothing when every page has a sibling loading.tsx', () => {
    const root = app([{ dir: '[locale]/(shop)', files: ['page.tsx', 'loading.tsx'] }]);
    expect(findRoutesWithoutLoading(root)).toEqual([]);
  });

  it('reports a page without loading.tsx', () => {
    const root = app([{ dir: '[locale]/(shop)/cart', files: ['page.tsx'] }]);
    expect(findRoutesWithoutLoading(root)).toEqual([join('[locale]', '(shop)', 'cart')]);
  });

  it('ignores the admin tree (English-only back office, no skeleton requirement)', () => {
    const root = app([{ dir: 'admin/orders', files: ['page.tsx'] }]);
    expect(findRoutesWithoutLoading(root)).toEqual([]);
  });

  it('ignores api route handlers', () => {
    const root = app([{ dir: 'api/ai/chat', files: ['route.ts'] }]);
    expect(findRoutesWithoutLoading(root)).toEqual([]);
  });

  it('ignores the test-only (shop)/__boom route (not a real storefront page)', () => {
    const root = app([{ dir: '[locale]/(shop)/%5F%5Fboom', files: ['page.tsx'] }]);
    expect(findRoutesWithoutLoading(root)).toEqual([]);
  });

  it('ignores every route where adding loading.tsx would break a real notFound()/redirect() (see comment)', () => {
    const root = app([
      { dir: '[locale]/(product)/p/[slug]', files: ['page.tsx'] },
      { dir: '[locale]/(checkout)/order/[orderNumber]/confirmation', files: ['page.tsx'] },
      { dir: '[locale]/(checkout)/checkout', files: ['page.tsx'] },
      { dir: '[locale]/(checkout)/checkout/pay/[orderId]', files: ['page.tsx'] },
      { dir: '[locale]/(shop)', files: ['page.tsx'] },
      { dir: '[locale]/(shop)/[...rest]', files: ['page.tsx'] },
      { dir: '[locale]/(shop)/offline', files: ['page.tsx'] },
      { dir: '[locale]/(shop)/b/[slug]', files: ['page.tsx'] },
      { dir: '[locale]/(shop)/c/[...slug]', files: ['page.tsx'] },
      { dir: '[locale]/(account)/account', files: ['page.tsx'] },
      { dir: '[locale]/(account)/account/orders', files: ['page.tsx'] },
      { dir: '[locale]/(account)/account/orders/[orderNumber]', files: ['page.tsx'] },
    ]);
    expect(findRoutesWithoutLoading(root)).toEqual([]);
  });
});
