import dynamic from 'next/dynamic';

/**
 * `react-markdown` + `remark-gfm` + `rehype-sanitize` pull in the whole unified/remark/rehype
 * AST pipeline — ~26 kB gzipped on its own (Task 19, 01-product-spec.md §6's 180 kB budget).
 * `Markdown` is rendered from several `'use client'` boundaries (product detail, reviews,
 * questions), which would otherwise force that whole pipeline into every route's initial JS even
 * though none of those callers need it to hydrate before first paint. `ssr: true` (the default)
 * keeps it fully server-rendered — this only moves its JS into its own lazily-fetched chunk.
 */
export const Markdown = dynamic(() => import('./markdown-impl').then((m) => m.Markdown));
