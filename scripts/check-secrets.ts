import { readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { listFiles } from './lib/source-scan';

export interface SecretFinding {
  file: string;
  line: number;
  pattern: string;
  excerpt: string;
}

/**
 * 11-security.md §11: "`git secrets`-style grep in CI for `sk_`, `SG.`, `-----BEGIN`."
 * Extended with the shapes of the providers this project actually uses (13 §3).
 * Every pattern requires a *value*, not just a prefix, so documentation stays clean.
 */
export const SECRET_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'sk_', re: /\bsk_(live|test)_[A-Za-z0-9]{16,}/ },
  { name: 'sk-ant', re: /\bsk-ant-[A-Za-z0-9-]{20,}/ },
  { name: 'SG.', re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/ },
  { name: '-----BEGIN', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'aws-access-key', re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'twilio-sid', re: /\bAC[0-9a-fA-F]{32}\b/ },
  { name: 'flutterwave', re: /\bFLWSECK(_TEST)?-[0-9a-zA-Z]{16,}/ },
  { name: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}/ },
  // Excludes localhost/127.0.0.1/0.0.0.0 (this project's own committed dev/test DB URL,
  // postgresql://hurbad:hurbad@localhost:5432/hurbad, appears in .env.example, .env.local,
  // .env.test, ci.yml and several progress docs — a throwaway local credential, not a production
  // secret) and requires at least 3 characters of username and password (tests/unit/lib/
  // db.test.ts's own isSupabaseUrl() fixtures use the placeholder "u:p@ep-cool-1...supabase.co",
  // which a real leaked credential never looks like). Neither exclusion narrows what a genuine
  // secret would match.
  {
    name: 'url-credentials',
    re: /\b(postgres(ql)?|redis|rediss):\/\/[^\s:@/]{3,}:[^\s:@/]{3,}@(?!(localhost|127\.0\.0\.1|0\.0\.0\.0)\b)/,
  },
];

const IGNORED_FILES = new Set(['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock']);
const MAX_BYTES = 2_000_000;

function redact(line: string, match: string): string {
  return line
    .replace(match, `${match.slice(0, 6)}…[redacted ${match.length} chars]`)
    .trim()
    .slice(0, 160);
}

/** Scans the working tree, or an explicit file list (e.g. staged files in a hook). */
export function checkSecrets(root: string, files?: string[]): SecretFinding[] {
  // An empty extension always matches (every string ends with ''), so this walks every file —
  // listFiles already skips node_modules/.next/.git/coverage/playwright-report/test-results,
  // the same directories scripts/check-sql.ts and scripts/check-images.ts already rely on it for.
  const candidates = files ?? listFiles(root, ['']).map((full) => relative(root, full).split('\\').join('/'));
  const findings: SecretFinding[] = [];

  for (const rel of candidates) {
    if (IGNORED_FILES.has(rel.split('/').pop() ?? rel)) continue;
    const full = resolve(root, rel);
    let content: string;
    try {
      if (statSync(full).size > MAX_BYTES) continue;
      content = readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    if (content.includes('\u0000')) continue; // binary

    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      if (line.includes('check-secrets-allow')) continue;
      for (const { name, re } of SECRET_PATTERNS) {
        const m = re.exec(line);
        if (m) findings.push({ file: rel, line: i + 1, pattern: name, excerpt: redact(line, m[0]) });
      }
    }
  }
  return findings;
}

function main(): void {
  const findings = checkSecrets(process.cwd());
  for (const f of findings) console.error(`${f.file}:${f.line}  [${f.pattern}]  ${f.excerpt}`);
  console.log(
    findings.length === 0
      ? 'check:secrets OK — no credential-shaped strings in the working tree'
      : `check:secrets FAILED — ${findings.length} finding(s). Rotate anything real, then purge it from history.`,
  );
  process.exit(findings.length === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
