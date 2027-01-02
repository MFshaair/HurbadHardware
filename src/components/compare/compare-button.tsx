'use client';

import { Scale } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useCompare, type CompareEntry } from './compare-store';

/**
 * `CompareButton` renders once per product card, so its category-conflict `Dialog` (and the Radix
 * `Dialog` runtime it needs) is split into its own lazily-fetched chunk (Task 19/24,
 * 01-product-spec.md §6's 180 kB budget): most comparisons never hit this rare conflict path.
 */
const CompareConflictDialog = dynamic(() =>
  import('./compare-conflict-dialog').then((m) => m.CompareConflictDialog),
);

export function CompareButton({ productId, categoryPath }: { productId: string; categoryPath: string }) {
  const t = useTranslations('compare');
  const { toggle, has } = useCompare();
  const [conflict, setConflict] = useState<CompareEntry | null>(null);
  const entry: CompareEntry = { id: productId, categoryPath };
  const active = has(productId);

  const onClick = (): void => {
    const result = toggle(entry);
    if (result === 'full') toast.error(t('limitReached'));
    if (result === 'category-conflict') setConflict(entry);
  };

  return (
    <>
      <Button variant={active ? 'ink' : 'outline'} onClick={onClick} aria-pressed={active}>
        <Scale className="size-4" aria-hidden />
        {active ? t('added') : t('compare')}
      </Button>
      {conflict !== null && (
        <CompareConflictDialog
          open
          onOpenChange={(open) => {
            if (!open) setConflict(null);
          }}
          onReplace={() => {
            toggle(conflict, { replaceCategory: true });
            setConflict(null);
          }}
        />
      )}
    </>
  );
}
