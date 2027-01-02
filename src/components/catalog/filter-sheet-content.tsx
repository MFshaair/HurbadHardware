'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { FacetDTO } from '@/features/catalog/dto';
import { FacetControl, useListingUrl } from './filter-controls';

export function FilterSheetContent({
  facets,
  resultCount,
  open,
  onOpenChange,
}: {
  facets: FacetDTO[];
  resultCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('catalog');
  const { clear } = useListingUrl();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto px-4">
        <SheetHeader>
          <SheetTitle>{t('filters')}</SheetTitle>
        </SheetHeader>
        {facets.map((f) => (
          <FacetControl key={f.key} facet={f} />
        ))}
        <SheetFooter className="sticky bottom-0 flex-row gap-2 bg-card pt-3">
          <Button variant="ghost" onClick={clear} className="flex-1">
            {t('clearAll')}
          </Button>
          <Button
            onClick={() => {
              onOpenChange(false);
            }}
            className="flex-1"
          >
            {t('showResults', { count: resultCount })}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
