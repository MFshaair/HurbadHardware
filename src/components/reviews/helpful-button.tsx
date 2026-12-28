'use client';

import { useOptimistic, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { voteReviewHelpful } from '@/features/reviews/actions';
import { Button } from '@/components/ui/button';

export function HelpfulButton({
  reviewId,
  count,
  voted,
  canVote,
}: {
  reviewId: string;
  count: number;
  voted: boolean;
  canVote: boolean;
}) {
  const t = useTranslations('reviews');
  const [state, setState] = useOptimistic({ count, voted });
  const [, startTransition] = useTransition();

  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={!canVote}
      aria-pressed={state.voted}
      onClick={() => {
        startTransition(async () => {
          setState({ count: state.count + (state.voted ? -1 : 1), voted: !state.voted });
          await voteReviewHelpful({ reviewId });
        });
      }}
    >
      {t('helpful', { count: state.count })}
    </Button>
  );
}
