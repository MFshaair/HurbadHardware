import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkSql } from '../../../scripts/check-sql';

function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'hh-sql-'));
  for (const [name, content] of Object.entries(files)) {
    const full = join(dir, name);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
  return dir;
}

describe('checkSql', () => {
  it('accepts Prisma.sql tagged templates and typed $queryRaw templates', () => {
    const dir = fixture({
      'src/features/catalog/queries.ts': [
        "import { Prisma } from '@prisma/client';",
        'const q = Prisma.sql`SELECT 1 FROM "Product" WHERE slug = ${slug}`;',
        'const rows = await db.$queryRaw<Row[]>`SELECT 1 WHERE id = ${id}`;',
      ].join('\n'),
    });
    expect(checkSql(dir)).toEqual([]);
  });

  it('flags $queryRawUnsafe and $executeRawUnsafe', () => {
    const dir = fixture({
      'src/features/catalog/queries.ts':
        'await db.$queryRawUnsafe(`SELECT * FROM "Product" WHERE slug = \'${slug}\'`);',
    });
    const findings = checkSql(dir);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.reason).toContain('$queryRawUnsafe');
  });

  it('flags string concatenation inside a SQL fragment', () => {
    const dir = fixture({
      'src/features/search/queries.ts': "const q = Prisma.sql`SELECT 1 WHERE slug = '` + slug + `'`;",
    });
    expect(checkSql(dir)).toHaveLength(1);
  });

  it('flags Prisma.raw with a non-literal argument', () => {
    const dir = fixture({ 'src/features/search/queries.ts': 'const order = Prisma.raw(sortKey);' });
    expect(checkSql(dir)[0]?.reason).toContain('Prisma.raw');
  });

  it('allows Prisma.raw with a string literal (fixed identifier)', () => {
    const dir = fixture({ 'src/x.ts': 'const order = Prisma.raw(\'p."createdAt" DESC\');' });
    expect(checkSql(dir)).toEqual([]);
  });

  it('ignores tests and scripts', () => {
    const dir = fixture({ 'tests/integration/x.test.ts': 'await db.$queryRawUnsafe(sql);' });
    expect(checkSql(dir)).toEqual([]);
  });
});
