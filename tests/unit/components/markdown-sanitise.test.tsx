import { readFileSync } from 'node:fs';
import { globSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Markdown } from '@/components/ui/markdown-impl';
import { XSS_PAYLOADS, XSS_SAFE_CONTENT } from '../security/xss-payloads';

describe('Markdown sanitisation (11 §3, 11 §11 XSS)', () => {
  it.each(XSS_PAYLOADS.map((p) => [p.name, p] as const))('neutralises: %s', (_name, payload) => {
    const { container } = render(<Markdown>{payload.markdown}</Markdown>);
    const html = container.innerHTML;
    for (const forbidden of payload.mustNotContain) {
      expect(html.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }
    // No element may carry an inline event handler, whatever the payload.
    for (const el of Array.from(container.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name.startsWith('on')).toBe(false);
      }
    }
    expect(container.querySelector('script')).toBeNull();
  });

  it.each(XSS_SAFE_CONTENT.map((p) => [p.name, p] as const))('preserves: %s', (_name, payload) => {
    const { container } = render(<Markdown>{payload.markdown}</Markdown>);
    for (const expected of payload.mustContain) expect(container.innerHTML).toContain(expected);
  });

  it('renders nothing dangerous for an empty or whitespace source', () => {
    const { container } = render(<Markdown>{'   '}</Markdown>);
    expect(container.querySelector('script')).toBeNull();
  });

  it('dangerouslySetInnerHTML is only ever fed through the escaping jsonLdScript() helper (11 §3)', () => {
    const root = resolve(__dirname, '../../..');
    const read = (p: string) => readFileSync(resolve(root, p), 'utf8');
    const files = globSync('src/**/*.{ts,tsx}', { cwd: root })
      .map((p) => p.split('\\').join('/'))
      .filter((p) => read(p).includes('dangerouslySetInnerHTML'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const src = read(file);
      const total = [...src.matchAll(/dangerouslySetInnerHTML/g)].length;
      const safe = [...src.matchAll(/dangerouslySetInnerHTML=\{jsonLdScript\(/g)].length;
      expect.soft(safe, `${file}: every dangerouslySetInnerHTML must be fed by jsonLdScript()`).toBe(total);
    }
    // JSON-LD must escape "<" so it can never break out of its <script> tag.
    const seo = read('src/lib/seo.ts');
    expect(seo).toMatch(/replace\(\/</);
  });
});
