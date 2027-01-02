import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditImages } from '../../../scripts/check-images';

function file(name: string, content: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'hh-img-'));
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

describe('auditImages', () => {
  it('accepts a compliant next/image usage', () => {
    const f = file(
      'good.tsx',
      `import Image from 'next/image';
export const A = () => <Image src={url} alt="Phone" width={400} height={400} sizes="(max-width:640px) 50vw, 25vw" />;`,
    );
    expect(auditImages([f])).toEqual([]);
  });

  it('flags a next/image without sizes', () => {
    const f = file(
      'nosizes.tsx',
      `import Image from 'next/image';
export const A = () => <Image src={url} alt="Phone" fill />;`,
    );
    expect(auditImages([f])[0]?.rule).toBe('MISSING_SIZES');
  });

  it('flags a raw img tag', () => {
    const f = file('raw.tsx', `export const A = () => <img src="/x.png" alt="x" />;`);
    expect(auditImages([f])[0]?.rule).toBe('RAW_IMG_TAG');
  });

  it('flags more than one priority image in a file', () => {
    const f = file(
      'two.tsx',
      `import Image from 'next/image';
export const A = () => (<><Image src={a} alt="a" sizes="100vw" priority /><Image src={b} alt="b" sizes="100vw" priority /></>);`,
    );
    expect(auditImages([f]).map((x) => x.rule)).toContain('MULTIPLE_PRIORITY');
  });

  it('flags a missing alt attribute', () => {
    const f = file(
      'noalt.tsx',
      `import Image from 'next/image';
export const A = () => <Image src={url} sizes="100vw" width={10} height={10} />;`,
    );
    expect(auditImages([f]).map((x) => x.rule)).toContain('MISSING_ALT');
  });

  it('flags unoptimized', () => {
    const f = file(
      'unopt.tsx',
      `import Image from 'next/image';
export const A = () => <Image src={url} alt="x" sizes="100vw" unoptimized />;`,
    );
    expect(auditImages([f]).map((x) => x.rule)).toContain('UNOPTIMIZED');
  });

  it('reports the 1-based line number of the finding', () => {
    const f = file('line.tsx', `import Image from 'next/image';\n\n<Image src={url} alt="x" fill />`);
    expect(auditImages([f])[0]?.line).toBe(3);
  });
});
