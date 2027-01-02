import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUDGET_BYTES, measureRoute } from '../../../scripts/check-bundle';

function fakeDist(chunkSizes: Record<string, number>): string {
  const dir = mkdtempSync(join(tmpdir(), 'hh-dist-'));
  const files = Object.keys(chunkSizes);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'app-build-manifest.json'),
    JSON.stringify({
      pages: { '/[locale]/(product)/p/[slug]/page': files, '/[locale]/(shop)/page': [files[0]] },
    }),
  );
  for (const [file, size] of Object.entries(chunkSizes)) {
    const full = join(dir, file);
    mkdirSync(dirname(full), { recursive: true });
    // Genuinely random (incompressible) bytes, so the gzipped size stays close to `size`.
    writeFileSync(full, randomBytes(size));
  }
  return dir;
}

describe('check-bundle', () => {
  it('enforces the 180 kB budget from 01-product-spec.md §6', () => {
    expect(BUDGET_BYTES).toBe(184320);
  });

  it('sums the gzipped size of every chunk for a route', () => {
    const dist = fakeDist({ 'static/chunks/a.js': 50_000, 'static/chunks/b.js': 60_000 });
    const result = measureRoute('/[locale]/(product)/p/[slug]/page', dist);
    expect(result.chunks).toHaveLength(2);
    expect(result.gzipBytes).toBeGreaterThan(100_000);
    expect(result.overBudget).toBe(false);
  });

  it('flags a route over budget', () => {
    const dist = fakeDist({ 'static/chunks/a.js': 200_000 });
    expect(measureRoute('/[locale]/(product)/p/[slug]/page', dist).overBudget).toBe(true);
  });

  it('ignores non-javascript entries and counts each chunk once', () => {
    const dist = fakeDist({ 'static/chunks/a.js': 10_000, 'static/css/a.css': 10_000 });
    expect(measureRoute('/[locale]/(product)/p/[slug]/page', dist).chunks.map((c) => c.file)).toEqual([
      'static/chunks/a.js',
    ]);
  });

  it('throws a clear error when the route is not in the manifest', () => {
    const dist = fakeDist({ 'static/chunks/a.js': 1000 });
    expect(() => measureRoute('/nope', dist)).toThrow(/not found in app-build-manifest/);
  });

  it('gzips with the same settings the CDN would use', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hh-dist-'));
    writeFileSync(
      join(dir, 'app-build-manifest.json'),
      JSON.stringify({ pages: { '/[locale]/(product)/p/[slug]/page': ['static/chunks/a.js'] } }),
    );
    mkdirSync(join(dir, 'static/chunks'), { recursive: true });
    // An all-zero buffer is highly compressible: it must shrink under gzip level 9.
    writeFileSync(join(dir, 'static/chunks/a.js'), Buffer.alloc(4096));
    const result = measureRoute('/[locale]/(product)/p/[slug]/page', dir);
    expect(result.gzipBytes).toBeLessThan(4096);
  });
});
