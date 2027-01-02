import { relative, resolve } from 'node:path';
import ts from 'typescript';
import { listFiles, readSource, repoRoot } from './lib/source-scan';

export interface SsrfFinding {
  file: string;
  line: number;
  expression: string;
}

/**
 * 11-security.md §11 SSRF: "no user-supplied URLs fetched server-side (tracking URLs are
 * stored, rendered as links only)". A target is safe when it is a string literal, a
 * same-origin path, a template whose substitutions are env values / module constants /
 * encoded query values, or an identifier bound to a module-level constant.
 */
export function checkSsrf(root: string): SsrfFinding[] {
  const findings: SsrfFinding[] = [];

  for (const file of listFiles(resolve(root, 'src'), ['.ts', '.tsx'])) {
    const rel = relative(root, file).split('\\').join('/');
    const text = readSource(file);
    // SSRF is specifically about our own server being tricked into fetching an attacker-chosen
    // target — a 'use client' component's fetch() runs in the visitor's own browser, not on our
    // server, so it's out of scope (e.g. the several admin media-upload components that fetch a
    // presigned upload URL the server already generated and handed back).
    if (/^\s*['"]use client['"];?\s*$/m.test(text.split('\n').slice(0, 3).join('\n'))) continue;
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);

    const moduleConstants = new Set<string>();
    for (const stmt of sf.statements) {
      if (ts.isVariableStatement(stmt)) {
        for (const d of stmt.declarationList.declarations)
          if (ts.isIdentifier(d.name)) moduleConstants.add(d.name.text);
      }
    }

    const isSafeTarget = (arg: ts.Expression): boolean => {
      if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) return true;
      if (ts.isTemplateExpression(arg)) {
        if (arg.head.text.startsWith('/')) return true; // same-origin path
        return arg.templateSpans.every((span) => {
          const t = span.expression.getText(sf);
          return (
            /^(env|publicEnv)\./.test(t) ||
            moduleConstants.has(t.split('.')[0] ?? '') ||
            t.includes('encodeURIComponent(')
          );
        });
      }
      if (ts.isIdentifier(arg)) return moduleConstants.has(arg.text);
      if (ts.isPropertyAccessExpression(arg)) {
        const rootId = arg.getText(sf).split('.')[0] ?? '';
        return rootId === 'env' || rootId === 'publicEnv' || moduleConstants.has(rootId);
      }
      return false;
    };

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(sf);
        if (
          callee === 'fetch' ||
          callee.endsWith('.fetch') ||
          callee === 'axios' ||
          callee.endsWith('.request')
        ) {
          const [target] = node.arguments;
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          const lineText = text.split('\n')[line - 1] ?? '';
          if (target && !isSafeTarget(target) && !lineText.includes('check-ssrf-allow')) {
            findings.push({
              file: rel,
              line,
              expression: target.getText(sf).slice(0, 120),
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
  const findings = checkSsrf(repoRoot());
  for (const f of findings) console.error(`${f.file}:${f.line}  fetch(${f.expression})`);
  console.log(
    findings.length === 0
      ? 'check:ssrf OK — no dynamic fetch targets'
      : `check:ssrf FAILED — ${findings.length} dynamic fetch target(s)`,
  );
  process.exit(findings.length === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
