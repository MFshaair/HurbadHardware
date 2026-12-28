'use client';

import Image from 'next/image';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReviewDTO } from '@/features/reviews';
import { Badge } from '@/components/ui/badge';
import { HelpfulButton } from './helpful-button';

export function ReviewCard({ review, canVote }: { review: ReviewDTO; canVote: boolean }) {
  const t = useTranslations('reviews');
  const format = useFormatter();
  return (
    <article className="border-b border-hairline py-5 last:border-0 dark:border-hairline-dark">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-0.5" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={i < review.rating ? 'text-primary' : 'text-ink-3 dark:text-on-dark-2'}>
              {t('starGlyph')}
            </span>
          ))}
        </span>
        {review.isVerifiedPurchase ? <Badge variant="secondary">{t('verified')}</Badge> : null}
      </div>
      {review.title !== null ? <h4 className="mt-2 font-medium">{review.title}</h4> : null}
      <p className="mt-1 text-sm whitespace-pre-line text-ink">{review.body}</p>
      {review.imageUrls.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {review.imageUrls.map((url) => (
            <div
              key={url}
              className="relative h-20 w-20 overflow-hidden rounded-md border border-hairline dark:border-hairline-dark"
            >
              <Image src={url} alt="" fill sizes="80px" className="object-cover" />
            </div>
          ))}
        </div>
      ) : null}
      <div className="mt-3 flex items-center justify-between text-xs text-ink-3 dark:text-on-dark-3">
        <span>
          {[
            review.authorName,
            format.dateTime(new Date(review.createdAt), { dateStyle: 'medium', timeZone: 'Africa/Nairobi' }),
          ].join(' · ')}
        </span>
        <HelpfulButton
          reviewId={review.id}
          count={review.helpfulCount}
          voted={review.votedByMe}
          canVote={canVote}
        />
      </div>
    </article>
  );
}
