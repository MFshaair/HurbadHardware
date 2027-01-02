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

  it('ignores the two routes where adding loading.tsx would break a real notFound()/redirect() (see comment)', () => {
    const root = app([
      { dir: '[locale]/(product)/p/[slug]', files: ['page.tsx'] },
      { dir: '[locale]/(checkout)/order/[orderNumber]/confirmation', files: ['page.tsx'] },
    ]);
    expect(findRoutesWithoutLoading(root)).toEqual([]);
  });
});
