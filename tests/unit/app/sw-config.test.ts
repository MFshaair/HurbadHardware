import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

describe('serwist wiring', () => {
  it('next.config.ts wraps the config with withSerwist pointing at src/app/sw.ts', () => {
    const cfg = read('next.config.ts');
    expect(cfg).toContain("import withSerwistInit from '@serwist/next'");
    expect(cfg).toContain("swSrc: 'src/app/sw.ts'");
    expect(cfg).toContain("swDest: 'public/sw.js'");
    expect(cfg).toContain("disable: process.env.NODE_ENV === 'development'");
  });

  it('tsconfig exposes the webworker lib and serwist typings', () => {
    const ts = JSON.parse(read('tsconfig.json')) as { compilerOptions: { lib: string[]; types?: string[] } };
    expect(ts.compilerOptions.lib).toContain('webworker');
    expect(ts.compilerOptions.types ?? []).toContain('@serwist/next/typings');
  });

  it('the service worker precaches the shell, caches media CacheFirst and falls back to /en/offline', () => {
    const sw = read('src/app/sw.ts');
    expect(sw).toContain('self.__SW_MANIFEST');
    expect(sw).toContain('skipWaiting: true');
    expect(sw).toContain('clientsClaim: true');
    // `serwist@9.6.0`'s real API names this `fallbacks: { entries: [...] }`, not the Workbox-era
    // `navigateFallback` option name — confirmed against the installed package's own type
    // declarations (no `navigateFallback` exists anywhere in serwist's public API).
    expect(sw).toContain('fallbacks');
    expect(sw).toContain('/en/offline');
    expect(sw).toContain('CacheFirst');
    expect(sw).toContain('NetworkFirst');
    expect(sw).toContain('hh-media');
    expect(sw).toContain('30 * 24 * 60 * 60');
  });

  it('the generated service worker is git-ignored', () => {
    expect(read('.gitignore')).toContain('public/sw.js');
  });
});
