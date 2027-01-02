import { relative, resolve } from 'node:path';
import ts from 'typescript';
import { listFiles, readSource, repoRoot } from './lib/source-scan';

export interface SqlFinding {
  file: string;
  line: number;
  reason: string;
}

const UNSAFE_METHODS = new Set(['$queryRawUnsafe', '$executeRawUnsafe']);

/**
 * 11-security.md §11 Injection: only Prisma client calls or Prisma.sql tagged templates.
 * Scans src/ for unsafe raw SQL: *Unsafe methods, concatenation inside a SQL fragment, and
 * Prisma.raw() with a non-literal argument.
 */
export function checkSql(root: string): SqlFinding[] {
  const findings: SqlFinding[] = [];

  for (const file of listFiles(resolve(root, 'src'), ['.ts', '.tsx'])) {
    const rel = relative(root, file).split('\\').join('/');
    const text = readSource(file);
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
    const at = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const name = node.expression.name.text;
        if (UNSAFE_METHODS.has(name)) {
          findings.push({
            file: rel,
            line: at(node),
            reason: `${name} is forbidden; use a Prisma.sql tagged template`,
          });
        }
        if (
          name === 'raw' &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === 'Prisma'
        ) {
          const [arg] = node.arguments;
          if (!arg || !ts.isStringLiteral(arg)) {
            findings.push({
              file: rel,
              line: at(node),
              reason:
                'Prisma.raw must receive a string literal; map user input through a closed record of Prisma.sql fragments',
            });
          }
        }
      }
      // `a + b + c` parses as nested BinaryExpressions ((a+b)+c); only evaluate the outermost
      // node of a `+`-chain so one concatenation isn't reported once per nesting level.
      const isPlus = (n: ts.Node): n is ts.BinaryExpression =>
        ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken;
      if (isPlus(node) && !isPlus(node.parent)) {
        const src = node.getText(sf);
        if (/SELECT |INSERT |UPDATE |DELETE |FROM |WHERE /i.test(src) && /[`'"]/.test(src)) {
          findings.push({ file: rel, line: at(node), reason: 'string concatenation in a SQL fragment' });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return findings;
}

function main(): void {
  const findings = checkSql(repoRoot());
  for (const f of findings) console.error(`${f.file}:${f.line}  ${f.reason}`);
  console.log(
    findings.length === 0
      ? 'check:sql OK — no unsafe SQL found'
      : `check:sql FAILED — ${findings.length} finding(s)`,
  );
  process.exit(findings.length === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
