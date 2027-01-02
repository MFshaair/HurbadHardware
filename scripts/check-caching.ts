import { relative, resolve } from 'node:path';
import { listFiles, readSource, repoRoot } from './lib/source-scan';

export interface CacheFinding {
  file: string;
  rule: 'UNTAGGED_CACHE' | 'MUTATION_WITHOUT_REVALIDATE';
}

/** Entities whose reads are cached with tags (02-architecture.md §8). */
const CACHED_ENTITIES = [
  'product',
  'category',
  'brand',
  'banner',
  'collection',
  'contentPage',
  'promotion',
  'attribute',
];

const CACHE_CALL = /unstable_cache\(([\s\S]*?)\n?\s*\);/g;

export function auditCaching(queryFiles: string[], serviceFiles: string[]): CacheFinding[] {
  const findings: CacheFinding[] = [];

  for (const file of queryFiles) {
    const source = readSource(file);
    for (const match of source.matchAll(CACHE_CALL)) {
      if (!/\btags\s*:/.test(match[1] ?? '')) findings.push({ file, rule: 'UNTAGGED_CACHE' });
    }
  }

  for (const file of serviceFiles) {
    const source = readSource(file);
    const mutates = CACHED_ENTITIES.some((entity) =>
      new RegExp(`prisma\\.${entity}\\.(create|update|upsert|delete|createMany|updateMany|deleteMany)`).test(
        source,
      ),
    );
    if (mutates && !source.includes('revalidateTag('))
      findings.push({ file, rule: 'MUTATION_WITHOUT_REVALIDATE' });
  }

  return findings;
}

function main(): void {
  const root = repoRoot();
  const featureFiles = listFiles(resolve(root, 'src/features'), ['.ts']);
  const queryFiles = featureFiles.filter((f) => f.endsWith('queries.ts') || f.includes('-queries.ts'));
  const serviceFiles = featureFiles.filter((f) => f.endsWith('service.ts'));

  const findings = auditCaching(queryFiles, serviceFiles);
  console.log(
    `check:caching — ${queryFiles.length} query file(s), ${serviceFiles.length} service file(s), ${findings.length} finding(s)`,
  );
  for (const f of findings) console.error(`  ${relative(root, f.file)}  ${f.rule}`);
  process.exit(findings.length === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
