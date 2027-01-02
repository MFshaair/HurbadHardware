import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface AssertionResult {
  // `name` is the assertion type (minScore/maxNumericValue/...), not the audit itself —
  // @lhci/utils's saved assertion-results.json carries the audit's own id separately.
  name: string;
  auditId: string;
  expected: number;
  actual: number;
  operator: string;
  level: string;
  url: string;
  passed: boolean;
}

const dir = process.argv[2] ?? '.lighthouseci';
const file = resolve(process.cwd(), dir, 'assertion-results.json');
if (!existsSync(file)) {
  console.log('lhci-gate: no assertion results — nothing to gate');
  process.exit(0);
}

const results = JSON.parse(readFileSync(file, 'utf8')) as AssertionResult[];
const breaches = results.filter((r) => {
  if (r.passed || r.level !== 'error') return false;
  // maxNumericValue: actual above expected; minScore: actual below expected.
  const overshoot =
    r.operator === '<=' ? (r.actual - r.expected) / r.expected : (r.expected - r.actual) / r.expected;
  return overshoot > 0.1;
});

for (const b of results.filter((r) => !r.passed)) {
  console.log(
    `${b.level.toUpperCase()} ${b.auditId} on ${b.url}: expected ${b.operator} ${b.expected}, got ${b.actual}`,
  );
}
console.log(
  breaches.length === 0
    ? 'lhci-gate OK (no error assertion breached by >10%)'
    : `lhci-gate FAILED — ${breaches.length} breach(es) over 10%`,
);
process.exit(breaches.length === 0 ? 0 : 1);
