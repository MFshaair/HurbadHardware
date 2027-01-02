import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const json = (p: string): unknown => JSON.parse(readFileSync(resolve(root, p), 'utf8'));

interface Lhrc {
  ci: {
    collect: {
      url: string[];
      numberOfRuns: number;
      settings: { formFactor: string; screenEmulation?: { mobile?: boolean }; budgetsPath?: string };
    };
    assert: { assertions: Record<string, [string, { minScore?: number; maxNumericValue?: number }]> };
    upload: { target: string };
  };
}

describe('.lighthouserc.json encodes the 01 §6 budget', () => {
  const rc = json('.lighthouserc.json') as Lhrc;

  it('collects the three required mobile URLs three times each (12 §1)', () => {
    // `preset: "mobile"` is not a real Lighthouse CLI choice (only "perf"/"experimental"/"desktop"
    // are — confirmed against the installed lighthouse@12.6.1's own --help output, and this
    // exact value made `pnpm lhci` fail outright with "Invalid values: Argument: preset"). Mobile
    // device emulation is controlled by `formFactor`/`screenEmulation` instead, set explicitly
    // here to the real mobile defaults rather than left to change silently with a future
    // Lighthouse upgrade.
    expect(rc.ci.collect.settings.formFactor).toBe('mobile');
    expect(rc.ci.collect.settings.screenEmulation?.mobile).toBe(true);
    expect(rc.ci.collect.numberOfRuns).toBe(3);
    expect(rc.ci.collect.url).toEqual([
      'http://localhost:3000/en',
      'http://localhost:3000/en/c/smartphones',
      'http://localhost:3000/en/p/samsung-galaxy-s25-256gb',
    ]);
  });

  it('fails (not warns) on performance < 0.85, LCP > 2.5 s and CLS > 0.1', () => {
    const a = rc.ci.assert.assertions;
    expect(a['categories:performance']).toEqual(['error', { minScore: 0.85 }]);
    expect(a['largest-contentful-paint']).toEqual(['error', { maxNumericValue: 2500 }]);
    expect(a['cumulative-layout-shift']).toEqual(['error', { maxNumericValue: 0.1 }]);
  });

  it('asserts the interaction proxy and the accessibility floor', () => {
    const a = rc.ci.assert.assertions;
    expect(a['total-blocking-time']?.[0]).toBe('error');
    expect(a['total-blocking-time']?.[1]?.maxNumericValue).toBe(200);
    expect(a['categories:accessibility']).toEqual(['error', { minScore: 1 }]);
    expect(a['server-response-time']).toEqual(['error', { maxNumericValue: 400 }]);
  });

  it('enforces the 180 kB initial-JS budget through a resource budget file', () => {
    expect(rc.ci.collect.settings.budgetsPath).toBe('./lighthouse-budgets.json');
    const budgets = json('lighthouse-budgets.json') as {
      path: string;
      resourceSizes: { resourceType: string; budget: number }[];
    }[];
    const productBudget = budgets.find((b) => b.path.includes('/p/'));
    const script = productBudget?.resourceSizes.find((r) => r.resourceType === 'script');
    expect(script?.budget).toBe(180); // kB, gzipped as served
    expect(
      (json('.lighthouserc.json') as Lhrc).ci.assert.assertions['resource-summary:script:size']?.[0],
    ).toBe('error');
  });
});
