import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { repoRoot } from './lib/source-scan';

/** 01-product-spec.md §6: initial JS on the product page must stay at or below 180 kB gzipped. */
export const BUDGET_BYTES = 180 * 1024;

/**
 * Real app-build-manifest.json route keys (confirmed against a `pnpm build` output): the
 * product and home pages live under route groups the plan's own literal keys got wrong —
 * `(product)` for the product page, `(shop)` for the home page, not `(shop)`/bare `page`.
 */
export const GATED_ROUTES = [
  '/[locale]/(product)/p/[slug]/page',
  '/[locale]/(shop)/c/[...slug]/page',
  '/[locale]/(shop)/page',
] as const;

export interface RouteBudgetResult {
  route: string;
  gzipBytes: number;
  overBudget: boolean;
  chunks: { file: string; gzipBytes: number }[];
}

interface AppBuildManifest {
  pages: Record<string, string[]>;
}

export function measureRoute(route: string, distDir = resolve(repoRoot(), '.next')): RouteBudgetResult {
  const manifest = JSON.parse(
    readFileSync(join(distDir, 'app-build-manifest.json'), 'utf8'),
  ) as AppBuildManifest;
  const files = manifest.pages[route];
  if (!files) {
    throw new Error(
      `Route "${route}" not found in app-build-manifest.json (known: ${Object.keys(manifest.pages).join(', ')})`,
    );
  }

  const seen = new Set<string>();
  const chunks: { file: string; gzipBytes: number }[] = [];
  for (const file of files) {
    if (!file.endsWith('.js') || seen.has(file)) continue;
    seen.add(file);
    chunks.push({ file, gzipBytes: gzipSync(readFileSync(join(distDir, file)), { level: 9 }).byteLength });
  }

  const gzipBytes = chunks.reduce((sum, c) => sum + c.gzipBytes, 0);
  return { route, gzipBytes, overBudget: gzipBytes > BUDGET_BYTES, chunks };
}

function main(): void {
  let failed = false;
  for (const route of GATED_ROUTES) {
    const result = measureRoute(route);
    const kb = (result.gzipBytes / 1024).toFixed(1);
    console.log(
      `${result.overBudget ? 'FAIL' : 'ok  '} ${route}: ${kb} kB gzipped (budget ${(BUDGET_BYTES / 1024).toFixed(0)} kB, ${result.chunks.length} chunks)`,
    );
    if (result.overBudget) {
      failed = true;
      for (const chunk of [...result.chunks].sort((a, b) => b.gzipBytes - a.gzipBytes).slice(0, 5)) {
        console.log(`      ${(chunk.gzipBytes / 1024).toFixed(1)} kB  ${chunk.file}`);
      }
    }
  }
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
