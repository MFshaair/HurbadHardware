import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditCaching } from '../../../scripts/check-caching';

function file(name: string, content: string): string {
  const path = join(mkdtempSync(join(tmpdir(), 'hh-cache-')), name);
  writeFileSync(path, content);
  return path;
}

describe('auditCaching', () => {
  it('accepts an unstable_cache call with tags', () => {
    const f = file(
      'queries.ts',
      `const get = unstable_cache(fn, ['product', slug], { tags: ['catalog', \`product:\${id}\`], revalidate: 3600 });`,
    );
    expect(auditCaching([f], [])).toEqual([]);
  });

  it('flags an unstable_cache call without tags', () => {
    const f = file('queries.ts', `const get = unstable_cache(fn, ['product', slug], { revalidate: 3600 });`);
    expect(auditCaching([f], [])[0]?.rule).toBe('UNTAGGED_CACHE');
  });

  it('flags a service that writes to a cached entity without revalidateTag', () => {
    const f = file(
      'service.ts',
      `export async function upsertProduct() { await prisma.product.update({ where, data }); }`,
    );
    expect(auditCaching([], [f])[0]?.rule).toBe('MUTATION_WITHOUT_REVALIDATE');
  });

  it('accepts a service that revalidates', () => {
    const f = file(
      'service.ts',
      `export async function upsertProduct() { await prisma.product.update({ where, data }); revalidateTag('catalog'); }`,
    );
    expect(auditCaching([], [f])).toEqual([]);
  });
});
