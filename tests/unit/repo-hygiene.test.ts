import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const json = (p: string): unknown => JSON.parse(readFileSync(resolve(root, p), 'utf8'));

describe('supply chain hygiene (11 §10)', () => {
  const pkg = json('package.json') as { engines?: Record<string, string>; packageManager?: string };

  it('pins the package manager and the node engine', () => {
    expect(pkg.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
    expect(pkg.engines?.node).toBe('>=22 <23');
    expect(pkg.engines?.pnpm).toMatch(/^>=10/);
  });

  it('commits the lockfile', () => {
    expect(existsSync(resolve(root, 'pnpm-lock.yaml'))).toBe(true);
    expect(readFileSync(resolve(root, '.gitignore'), 'utf8')).not.toMatch(/^\s*pnpm-lock\.yaml\s*$/m);
  });

  it('has a Renovate config with a weekly schedule and lock-file maintenance', () => {
    const renovate = json('renovate.json') as Record<string, unknown>;
    expect(renovate.extends).toContain('config:recommended');
    expect(JSON.stringify(renovate)).toContain('before 6am on monday');
    expect(renovate.lockFileMaintenance).toBeDefined();
  });

  it('CI runs the audit and all four security scripts in the static job', () => {
    const ci = readFileSync(resolve(root, '.github/workflows/ci.yml'), 'utf8');
    for (const cmd of [
      'pnpm audit --prod --audit-level=high',
      'pnpm check:secrets',
      'pnpm check:sql',
      'pnpm check:audit',
      'pnpm check:ssrf',
    ]) {
      expect(ci).toContain(cmd);
    }
  });
});
