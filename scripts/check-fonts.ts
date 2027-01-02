import { relative, resolve } from 'node:path';
import { listFiles, readSource, repoRoot } from './lib/source-scan';

export interface FontFinding {
  file: string;
  rule: 'GOOGLE_FONTS_LINK' | 'NEXT_FONT_GOOGLE' | 'MISSING_FONTSOURCE_IMPORT' | 'MISSING_FONT_DISPLAY_SWAP';
}

/**
 * 10-design-system.md §1's two visible type families, confirmed against `src/app/globals.css`'s
 * real `@import` list (not `@fontsource-variable/inter`, as the plan assumed — this codebase's
 * display font is Sora and its body font is DM Sans; JetBrains Mono is imported for code/SKU
 * text but isn't one of the two families this rule is about).
 */
const REQUIRED_IMPORTS = ['@fontsource-variable/sora', '@fontsource-variable/dm-sans'];

/** 10-design-system.md §1: self-hosted variable fonts only; 11-security.md §7 CSP is font-src 'self'. */
export function auditFonts(files: string[], globalsCss: string): FontFinding[] {
  const findings: FontFinding[] = [];
  const all = files.map((file) => ({ file, source: readSource(file) }));

  for (const { file, source } of all) {
    if (/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(source))
      findings.push({ file, rule: 'GOOGLE_FONTS_LINK' });
    if (/from ['"]next\/font\/google['"]/.test(source)) findings.push({ file, rule: 'NEXT_FONT_GOOGLE' });
  }

  for (const pkg of REQUIRED_IMPORTS) {
    if (!all.some(({ source }) => source.includes(pkg))) {
      findings.push({ file: 'src/app/[locale]/layout.tsx', rule: 'MISSING_FONTSOURCE_IMPORT' });
    }
  }

  if (!/font-display\s*:\s*swap/.test(globalsCss)) {
    findings.push({ file: 'src/app/globals.css', rule: 'MISSING_FONT_DISPLAY_SWAP' });
  }

  return findings;
}

function main(): void {
  const root = repoRoot();
  // This codebase imports its fonts with plain `@import '@fontsource-variable/…';` statements
  // directly in globals.css (not from src/app/layout.tsx, as the plan assumed), so the import
  // scan needs globals.css in its file list too, alongside every component/page file.
  const globalsCssPath = resolve(root, 'src/app/globals.css');
  const files = [...listFiles(resolve(root, 'src/app'), ['.tsx', '.ts']), globalsCssPath];
  const globalsCssOwnText = readSource(globalsCssPath);
  // `font-display: swap` lives inside the imported fontsource packages' own CSS (confirmed: both
  // @fontsource-variable/sora and @fontsource-variable/dm-sans declare it), not as literal text
  // in globals.css itself, so the swap check needs each imported package's resolved CSS too.
  const importedCss = REQUIRED_IMPORTS.filter((pkg) => globalsCssOwnText.includes(pkg))
    .map((pkg) => {
      try {
        return readSource(resolve(root, 'node_modules', pkg, 'index.css'));
      } catch {
        return '';
      }
    })
    .join('\n');
  const globalsCss = `${globalsCssOwnText}\n${importedCss}`;
  const findings = auditFonts(files, globalsCss);

  console.log(`check:fonts — ${files.length} file(s) scanned, ${findings.length} finding(s)`);
  for (const f of findings) console.error(`  ${relative(root, f.file)}  ${f.rule}`);
  process.exit(findings.length === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
