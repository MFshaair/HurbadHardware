import { relative, resolve } from 'node:path';
import ts from 'typescript';
import { listFiles, readSource, repoRoot } from './lib/source-scan';

export interface AuditFinding {
  file: string;
  line: number;
  action: string;
  auth: string;
  reason: string;
}

const WRITE_LEVELS = new Set(['staff', 'manager', 'admin']);

/**
 * 04-api-contracts.md §11 ("all with audit") and 11-security.md §11 ("Admin actions audited").
 * Read-only admin queries are exempt, but only by explicit name so a new unaudited mutation
 * cannot hide behind a generic exemption.
 */
export const READ_ONLY_ALLOWLIST = new Set([
  'adminGetDashboard',
  'adminListProducts',
  'adminGetProduct',
  'adminListOrders',
  'adminGetOrder',
  'adminListCustomers',
  'adminGetCustomer',
  'adminListAuditLog',
  'adminGlobalSearch',
  // Confirmed read-only: its handler only calls buildReport(), a pure db.*.findMany() read with
  // no write anywhere in its call chain (src/features/admin/reports.ts).
  'adminPreviewReport',
]);

export function checkAudit(root: string): AuditFinding[] {
  const findings: AuditFinding[] = [];

  // listFiles filters by endsWith, so 'actions.ts' matches both admin-actions.ts and actions.ts —
  // the same *actions.ts glob the plan's draft scans with globSync.
  for (const file of listFiles(resolve(root, 'src/features'), ['actions.ts'])) {
    const rel = relative(root, file).split('\\').join('/');
    const text = readSource(file);
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.ES2022, true);

    const visit = (node: ts.Node): void => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        ts.isCallExpression(node.initializer) &&
        ts.isIdentifier(node.initializer.expression) &&
        node.initializer.expression.text === 'createAction'
      ) {
        const actionName = node.name.text;
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        const [arg] = node.initializer.arguments;
        if (!arg || !ts.isObjectLiteralExpression(arg)) {
          findings.push({
            file: rel,
            line,
            action: actionName,
            auth: 'unknown',
            reason: 'createAction options must be an object literal so they can be statically checked',
          });
          return;
        }
        const prop = (name: string) =>
          arg.properties.find(
            (p): p is ts.PropertyAssignment =>
              ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === name,
          );
        const authProp = prop('auth');
        const auth =
          authProp && ts.isStringLiteralLike(authProp.initializer) ? authProp.initializer.text : 'unknown';
        const hasAudit = prop('audit') !== undefined;

        if (!hasAudit && !READ_ONLY_ALLOWLIST.has(actionName)) {
          if (WRITE_LEVELS.has(auth)) {
            findings.push({
              file: rel,
              line,
              action: actionName,
              auth,
              reason: `auth: '${auth}' action must set audit (04 §11, 11 §11)`,
            });
          } else if (actionName.startsWith('admin')) {
            findings.push({
              file: rel,
              line,
              action: actionName,
              auth,
              reason: 'admin-prefixed action must set audit and a staff+ auth level',
            });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return findings;
}

function main(): void {
  const findings = checkAudit(repoRoot());
  for (const f of findings) console.error(`${f.file}:${f.line}  ${f.action} (auth: ${f.auth}) — ${f.reason}`);
  console.log(
    findings.length === 0
      ? 'check:audit OK — every admin mutation is audited'
      : `check:audit FAILED — ${findings.length} unaudited action(s)`,
  );
  process.exit(findings.length === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
