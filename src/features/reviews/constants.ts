/**
 * `REVIEW_SORTS`/`ReviewSort` split out of `schemas.ts` (Task 19, 01-product-spec.md §6's 180 kB
 * budget): `schemas.ts` imports `zod` at module scope, so any client component that only needs
 * this plain sort-option list — `review-list.tsx`, rendered on the product page — was dragging
 * the whole zod runtime (~26 kB gzipped) into the client bundle along with it, despite never
 * calling any zod schema itself.
 */
export const REVIEW_SORTS = ['recent', 'helpful', 'rating_desc', 'rating_asc'] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number];
