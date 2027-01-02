/**
 * Payloads used against every renderer that accepts untrusted or admin-authored text
 * (product descriptions, content pages, review bodies). 11-security.md §3: rendering is
 * react-markdown + rehype-sanitize with the GitHub schema minus raw HTML.
 */
export const XSS_PAYLOADS = [
  {
    name: 'script tag',
    markdown: '<script>window.__pwned = 1</script>',
    mustNotContain: ['<script', '__pwned'],
  },
  { name: 'img onerror', markdown: '<img src=x onerror="window.__pwned=1">', mustNotContain: ['onerror'] },
  // The malformed self-closing `<svg/onload=...>` isn't a tag micromark recognises, so it's
  // rendered as escaped text (`&lt;svg/onload=alert(1)&gt;`) rather than parsed as an element —
  // no live attribute is ever created (covered by the "no element carries on*" check below), so
  // the literal word "onload" surviving as inert page text isn't a vulnerability to assert against.
  { name: 'svg onload', markdown: '<svg/onload=alert(1)>', mustNotContain: ['<svg'] },
  { name: 'javascript: link', markdown: '[click me](javascript:alert(1))', mustNotContain: ['javascript:'] },
  { name: 'JaVaScRiPt: link', markdown: '[click me](JaVaScRiPt:alert(1))', mustNotContain: ['avascript:'] },
  {
    name: 'data: html link',
    markdown: '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
    mustNotContain: ['data:text/html'],
  },
  { name: 'vbscript: link', markdown: '[x](vbscript:msgbox(1))', mustNotContain: ['vbscript:'] },
  {
    name: 'image with javascript src',
    markdown: '![x](javascript:alert(1))',
    mustNotContain: ['javascript:'],
  },
  { name: 'iframe', markdown: '<iframe src="https://evil.example"></iframe>', mustNotContain: ['<iframe'] },
  {
    name: 'object/embed',
    markdown: '<object data="https://evil.example"></object><embed src="x">',
    mustNotContain: ['<object', '<embed'],
  },
  {
    name: 'form action',
    markdown: '<form action="https://evil.example"><input name="p"></form>',
    mustNotContain: ['<form'],
  },
  { name: 'style tag', markdown: '<style>body{display:none}</style>', mustNotContain: ['<style'] },
  {
    name: 'inline style expression',
    markdown: '<p style="background:url(javascript:alert(1))">x</p>',
    mustNotContain: ['javascript:'],
  },
  {
    name: 'event handler on allowed tag',
    markdown: '<a href="https://ok.example" onmouseover="alert(1)">x</a>',
    mustNotContain: ['onmouseover'],
  },
  {
    name: 'meta refresh',
    markdown: '<meta http-equiv="refresh" content="0;url=https://evil.example">',
    mustNotContain: ['<meta'],
  },
  { name: 'base tag', markdown: '<base href="https://evil.example/">', mustNotContain: ['<base'] },
  {
    name: 'html comment conditional',
    markdown: '<!--[if IE]><script>alert(1)</script><![endif]-->',
    mustNotContain: ['<script'],
  },
  { name: 'encoded script', markdown: '&lt;script&gt;alert(1)&lt;/script&gt;', mustNotContain: ['<script'] },
  {
    name: 'markdown link title breakout',
    markdown: '[x](https://ok.example "a\\" onmouseover=\\"alert(1)")',
    mustNotContain: ['onmouseover'],
  },
  {
    name: 'nested markdown image in link',
    markdown: '[![x](https://ok.example/i.png)](javascript:alert(1))',
    mustNotContain: ['javascript:'],
  },
] as const satisfies readonly { name: string; markdown: string; mustNotContain: readonly string[] }[];

/** Content that must survive sanitisation — the renderer must stay useful (D9, C3 descriptions). */
export const XSS_SAFE_CONTENT = [
  { name: 'heading', markdown: '## Specifications', mustContain: ['Specifications'] },
  { name: 'bold and list', markdown: '**Fast** charging\n\n- 45W\n- USB-C', mustContain: ['<strong', '<li'] },
  {
    name: 'https link',
    markdown: '[Warranty](https://hurbad.example/en/pages/warranty)',
    mustContain: ['href="https://hurbad.example/en/pages/warranty"'],
  },
  {
    name: 'table',
    markdown: '| Spec | Value |\n| --- | --- |\n| RAM | 8GB |',
    mustContain: ['<table', 'RAM'],
  },
  { name: 'code block', markdown: '```\nAT+CGDCONT\n```', mustContain: ['<code'] },
] as const;
