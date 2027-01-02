import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function repoRoot(): string {
  return resolve(__dirname, '../..');
}

const SKIP = new Set(['node_modules', '.next', '.git', 'coverage', 'playwright-report', 'test-results']);

/** Recursively lists files under `dir` whose name ends with one of `extensions`. */
export function listFiles(dir: string, extensions: string[]): string[] {
  const out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, extensions));
    else if (extensions.some((ext) => entry.endsWith(ext))) out.push(full);
  }
  return out.sort();
}

export function readSource(file: string): string {
  return readFileSync(file, 'utf8');
}
