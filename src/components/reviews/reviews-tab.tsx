'use client';

import dynamic from 'next/dynamic';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/lib/i18n/navigation';
import { listReviews } from '@/features/reviews/actions';
import type { ReviewDTO, ReviewSummaryDTO, ReviewSort } from '@/features/reviews';
import { ReviewSummary } from './review-summary';
import { ReviewList } from './review-list';

/**
 * `WriteReviewForm` (its image upload, especially) is only ever rendered for the small share of
 * visitors `canReview` is true for, so it is split into its own lazily-fetched chunk (Task 19/24,
 * 01-product-spec.md §6's 180 kB budget) rather than shipping it to every product-page visitor.
 */
const WriteReviewForm = dynamic(() => import('./write-review-form').then((m) => m.WriteReviewForm));

export function ReviewsTab({
  productId,
  initialItems,
  initialSummary,
  canReview,
  isSignedIn,
}: {
  productId: string;
  initialItems: ReviewDTO[];
  initialSummary: ReviewSummaryDTO;
  canReview: boolean;
  isSignedIn: boolean;
}) {
  const t = useTranslations('reviews');
  const [items, setItems] = useState(initialItems);
  const [summary, setSummary] = useState(initialSummary);
  const [sort, setSort] = useState<ReviewSort>('recent');
  const [, startTransition] = useTransition();

  function reload(next: ReviewSort): void {
    setSort(next);
    startTransition(async () => {
      const res = await listReviews({ productId, page: 1, sort: next });
      if (res.ok) {
        setItems(res.data.items);
        setSummary(res.data.summary);
      }
    });
  }

  return (
    <div className="space-y-6">
      <ReviewSummary summary={summary} />
      {canReview ? (
        <WriteReviewForm
          productId={productId}
          onSubmitted={() => {
            reload(sort);
          }}
        />
      ) : isSignedIn ? (
        <p className="rounded-lg border border-hairline bg-card p-4 text-sm text-ink-2 dark:border-hairline-dark dark:text-on-dark-2">
          {t('notEligible')}
        </p>
      ) : (
        <p className="rounded-lg border border-hairline bg-card p-4 text-sm text-ink-2 dark:border-hairline-dark dark:text-on-dark-2">
          {t.rich('signInToReview', {
            link: (chunks) => (
              <Link href="/sign-in" className="text-primary-deep underline dark:text-primary">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}
      <ReviewList items={items} sort={sort} onSortChange={reload} canVote={isSignedIn} />
    </div>
  );
}
