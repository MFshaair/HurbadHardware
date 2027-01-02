'use client';

import { SlidersHorizontal } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { FacetDTO } from '@/features/catalog/dto';

/**
 * The mobile filter drawer's content (and the Radix `Dialog`/`Sheet` runtime it needs) is split
 * into its own lazily-fetched chunk (Task 19/24, 01-product-spec.md §6's 180 kB budget): the
 * trigger button here has no Radix dependency of its own, so closed-by-default visitors never pay
 * for it. Crucially, the trigger is a plain `<Button>` — not a Radix `SheetTrigger` — and the whole
 * `Sheet` only mounts once `open` is true, the same gating already proven for
 * `WishlistSignInDialog`/`CompareConflictDialog`: an unconditional `next/dynamic()` reached from a
 * Server Component (as the very first cut of this split was, wrapping the whole original
 * `FilterSheet` behind `dynamic()`) does not actually defer anything — webpack still merges the
 * async chunk back into the page's eager bundle whenever a synchronous sibling (here,
 * `FilterSidebar`) shares a module with it (`filter-controls.tsx`). Only gating the import behind
 * real client state, evaluated false on first render, keeps it out of the initial bundle.
 */
const FilterSheetContent = dynamic(() => import('./filter-sheet-content').then((m) => m.FilterSheetContent));

export function FilterSheet({ facets, resultCount }: { facets: FacetDTO[]; resultCount: number }) {
  const t = useTranslations('catalog');
  const [open, setOpen] = useState(false);
  if (facets.length === 0) return null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="lg:hidden"
        onClick={() => {
          setOpen(true);
        }}
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        {t('filters')}
      </Button>
      {open && (
        <FilterSheetContent facets={facets} resultCount={resultCount} open={open} onOpenChange={setOpen} />
      )}
    </>
  );
}
