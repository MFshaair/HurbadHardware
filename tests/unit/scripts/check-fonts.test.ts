import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditFonts } from '../../../scripts/check-fonts';

const goodCss = `@theme { --font-sans: "DM Sans Variable", ui-sans-serif; --font-display: "Sora Variable", var(--font-sans); }
@font-face { font-display: swap; }`;

function file(name: string, content: string): string {
  const path = join(mkdtempSync(join(tmpdir(), 'hh-font-')), name);
  writeFileSync(path, content);
  return path;
}

describe('auditFonts', () => {
  it('accepts a layout that imports both fontsource packages', () => {
    const f = file(
      'layout.tsx',
      `import '@fontsource-variable/dm-sans';\nimport '@fontsource-variable/sora';`,
    );
    expect(auditFonts([f], goodCss)).toEqual([]);
  });

  it('flags a fonts.googleapis.com link', () => {
    const f = file(
      'layout.tsx',
      `import '@fontsource-variable/dm-sans';\nimport '@fontsource-variable/sora';\n<link href="https://fonts.googleapis.com/css2?family=DM+Sans" />`,
    );
    expect(auditFonts([f], goodCss).map((x) => x.rule)).toContain('GOOGLE_FONTS_LINK');
  });

  it('flags next/font/google', () => {
    const f = file(
      'layout.tsx',
      `import { Inter } from 'next/font/google';\nimport '@fontsource-variable/dm-sans';\nimport '@fontsource-variable/sora';`,
    );
    expect(auditFonts([f], goodCss).map((x) => x.rule)).toContain('NEXT_FONT_GOOGLE');
  });

  it('flags a missing fontsource import', () => {
    const f = file('layout.tsx', `import '@fontsource-variable/dm-sans';`);
    expect(auditFonts([f], goodCss).map((x) => x.rule)).toContain('MISSING_FONTSOURCE_IMPORT');
  });

  it('flags css without font-display: swap', () => {
    const f = file(
      'layout.tsx',
      `import '@fontsource-variable/dm-sans';\nimport '@fontsource-variable/sora';`,
    );
    expect(auditFonts([f], '@theme { --font-sans: x; }').map((x) => x.rule)).toContain(
      'MISSING_FONT_DISPLAY_SWAP',
    );
  });
});
