import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkSsrf } from '../../../scripts/check-ssrf';

const fixture = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), 'hh-ssrf-'));
  for (const [name, content] of Object.entries(files)) {
    const full = join(dir, name);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
  return dir;
};

describe('checkSsrf', () => {
  it('accepts a literal URL', () => {
    expect(checkSsrf(fixture({ 'src/a.ts': "await fetch('https://api.stripe.com/v3/x');" }))).toEqual([]);
  });
  it('accepts an env-derived base URL template', () => {
    expect(checkSsrf(fixture({ 'src/a.ts': 'await fetch(`${env.STRIPE_BASE_URL}/charges`);' }))).toEqual([]);
  });
  it('accepts a module-level constant', () => {
    expect(
      checkSsrf(
        fixture({
          'src/a.ts': "const SITEVERIFY = 'https://x/y';\nawait fetch(SITEVERIFY, { method: 'POST' });",
        }),
      ),
    ).toEqual([]);
  });
  it('accepts a same-origin path with encoded input', () => {
    expect(
      checkSsrf(fixture({ 'src/a.ts': 'await fetch(`/api/search/suggest?q=${encodeURIComponent(q)}`);' })),
    ).toEqual([]);
  });
  it('flags fetch of a value from the request input', () => {
    expect(
      checkSsrf(
        fixture({
          'src/a.ts': 'export async function h(input: { url: string }) { await fetch(input.url); }',
        }),
      ),
    ).toHaveLength(1);
  });
  it('flags fetch of a function parameter', () => {
    expect(
      checkSsrf(fixture({ 'src/a.ts': 'export async function h(url: string) { return fetch(url); }' })),
    ).toHaveLength(1);
  });
});
