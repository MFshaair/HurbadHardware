'use client';

import { Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReviewSummaryDTO } from '@/features/reviews';
import { cn } from '@/lib/utils';

const LEVELS = ['5', '4', '3', '2', '1'] as const;

export function ReviewSummary({ summary }: { summary: ReviewSummaryDTO }) {
  const t = useTranslations('reviews');

  return (
    <div className="grid gap-6 rounded-lg border border-hairline bg-card p-5 sm:grid-cols-[auto_1fr] dark:border-hairline-dark">
      <div className="text-center sm:text-start">
        <p className="font-display text-5xl font-bold">{summary.avg.toFixed(1)}</p>
        <span className="flex items-center justify-center gap-0.5 sm:justify-start" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <Star
              key={i}
              className={cn(
                'size-4',
                i < Math.round(summary.avg) ? 'fill-primary text-primary' : 'text-ink-3 dark:text-on-dark-2',
              )}
            />
          ))}
        </span>
        <p className="mt-1 text-sm text-ink-2 dark:text-on-dark-2">
          {summary.total === 0 ? t('none') : t('count', { count: summary.total })}
        </p>
      </div>
      <ul className="space-y-1.5">
        {LEVELS.map((level) => {
          const count = summary.counts[level];
          const pct = summary.total === 0 ? 0 : Math.round((count / summary.total) * 100);
          return (
            <li key={level} className="flex items-center gap-3 text-sm">
              <span className="w-12 flex-none text-ink-2 dark:text-on-dark-2">
                {t('stars', { n: Number(level) })}
              </span>
              <span
                role="meter"
                aria-label={t('stars', { n: Number(level) })}
                aria-valuenow={Number(level)}
                aria-valuemin={1}
                aria-valuemax={5}
                aria-valuetext={t('barValue', { count, pct })}
                className="h-2 flex-1 overflow-hidden rounded-full bg-soft dark:bg-night-3"
              >
                <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </span>
              <span className="w-8 flex-none text-end text-ink-3 dark:text-on-dark-3">{count}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
