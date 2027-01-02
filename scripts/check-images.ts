import { relative, resolve } from 'node:path';
import { listFiles, readSource, repoRoot } from './lib/source-scan';

export interface ImageFinding {
  file: string;
  line: number;
  rule: 'MISSING_SIZES' | 'RAW_IMG_TAG' | 'MULTIPLE_PRIORITY' | 'MISSING_ALT' | 'UNOPTIMIZED';
}

/**
 * Matches a whole <Image …/> element, including one spanning several lines. Requires the
 * self-closing `/>` rather than a bare `>` — `next/image`'s `Image` never takes children, and an
 * attribute expression can itself contain a bare `>` (e.g. `alt={x.length > 0 ? x : y}`), which
 * would otherwise truncate the match before reaching attributes declared later in the tag.
 */
const IMAGE_TAG = /<Image\b[\s\S]*?\/>/g;
const RAW_IMG = /<img\b/g;

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split('\n').length;
}

export function auditImages(files: string[]): ImageFinding[] {
  const findings: ImageFinding[] = [];

  for (const file of files) {
    const source = readSource(file);
    let priorityCount = 0;

    for (const match of source.matchAll(IMAGE_TAG)) {
      const tag = match[0];
      const line = lineOf(source, match.index);
      if (!/\bsizes=/.test(tag)) findings.push({ file, line, rule: 'MISSING_SIZES' });
      if (!/\balt=/.test(tag)) findings.push({ file, line, rule: 'MISSING_ALT' });
      if (/\bunoptimized\b/.test(tag)) findings.push({ file, line, rule: 'UNOPTIMIZED' });
      if (/\bpriority\b/.test(tag)) {
        priorityCount += 1;
        if (priorityCount > 1) findings.push({ file, line, rule: 'MULTIPLE_PRIORITY' });
      }
    }

    for (const match of source.matchAll(RAW_IMG)) {
      findings.push({ file, line: lineOf(source, match.index), rule: 'RAW_IMG_TAG' });
    }
  }

  return findings;
}

function main(): void {
  const root = repoRoot();
  const files = [
    ...listFiles(resolve(root, 'src/app'), ['.tsx']),
    ...listFiles(resolve(root, 'src/components'), ['.tsx']),
  ].filter((f) => !f.includes('components/admin') && !f.includes('app/admin'));

  const findings = auditImages(files);
  console.log(`check:images — scanned ${files.length} files, ${findings.length} finding(s)`);
  for (const f of findings) console.error(`  ${relative(root, f.file)}:${f.line}  ${f.rule}`);
  process.exit(findings.length === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
