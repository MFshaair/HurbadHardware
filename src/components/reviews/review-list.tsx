'use client';

import { useTranslations } from 'next-intl';
import type { ReviewDTO } from '@/features/reviews';
import { REVIEW_SORTS, type ReviewSort } from '@/features/reviews/constants';
import { ReviewCard } from './review-card';

export function ReviewList({
  items,
  sort,
  onSortChange,
  canVote,
}: {
  items: ReviewDTO[];
  sort: ReviewSort;
  onSortChange: (s: ReviewSort) => void;
  canVote: boolean;
}) {
  const t = useTranslations('reviews');
  return (
    <div>
      <div className="flex items-center justify-between">
        {/* Phase 7 Task 13 (Lighthouse heading-order): same reasoning as spec-table.tsx — the
            first heading inside this Radix Tabs panel, directly under the product page's <h1>. */}
        <h2 className="font-display text-lg font-bold">{t('listTitle')}</h2>
        <select
          aria-label={t('sort')}
          value={sort}
          className="h-10 rounded-md border border-input bg-card px-3 text-sm"
          onChange={(e) => {
            onSortChange(e.target.value as ReviewSort);
          }}
        >
          {REVIEW_SORTS.map((s) => (
            <option key={s} value={s}>
              {t(`sorts.${s}`)}
            </option>
          ))}
        </select>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-ink-2 dark:text-on-dark-2">{t('none')}</p>
      ) : (
        items.map((r) => <ReviewCard key={r.id} review={r} canVote={canVote} />)
      )}
    </div>
  );
}
