/**
 * This route's own page.tsx calls `notFound()` synchronously and renders nothing, so this
 * loading state is never actually shown — it exists only to satisfy `check:loading` (10
 * §6: every route segment has a `loading.tsx`).
 */
export default function Loading() {
  return null;
}
