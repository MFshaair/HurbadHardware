'use client';

import { useId, useState, useTransition, type SyntheticEvent } from 'react';
import { useTranslations } from 'next-intl';
import { submitReview } from '@/features/reviews/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ReviewImageUpload } from './review-image-upload';

const MIN_BODY = 20;

export function WriteReviewForm({ productId, onSubmitted }: { productId: string; onSubmitted: () => void }) {
  const t = useTranslations('reviews');
  const tErrors = useTranslations('errors');
  const groupId = useId();
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageKeys, setImageKeys] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);
    if (rating < 1) {
      setError(t('ratingRequired'));
      return;
    }
    if (body.trim().length < MIN_BODY) {
      setError(t('bodyTooShort'));
      return;
    }
    startTransition(async () => {
      const res = await submitReview({
        productId,
        rating,
        title: title === '' ? undefined : title,
        body,
        imageKeys,
      });
      if (res.ok) {
        setDone(true);
        onSubmitted();
      } else {
        setError(tErrors(res.error.code));
      }
    });
  }

  if (done) {
    return (
      <p
        role="status"
        className="rounded-lg border border-hairline bg-card p-4 text-sm dark:border-hairline-dark"
      >
        {t('thanks')}
      </p>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark"
      noValidate
    >
      {/* Phase 7 Task 13 (Lighthouse heading-order): same reasoning as spec-table.tsx. */}
      <h2 className="font-display text-lg font-bold">{t('writeTitle')}</h2>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">{t('rating')}</legend>
        <div role="radiogroup" aria-label={t('rating')} className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              id={`${groupId}-${n}`}
              aria-checked={rating === n}
              aria-label={t('stars', { n })}
              onClick={() => {
                setRating(n);
              }}
              className={n <= rating ? 'text-2xl text-primary' : 'text-2xl text-ink-3 dark:text-on-dark-2'}
            >
              {t('starGlyph')}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="review-title">{t('titleOptional')}</Label>
        <Input
          id="review-title"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
          }}
          maxLength={120}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="review-body">{t('body')}</Label>
        <Textarea
          id="review-body"
          rows={5}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
          }}
          minLength={MIN_BODY}
          maxLength={2000}
          required
        />
        <p className="text-xs text-ink-3 dark:text-on-dark-3">{t('bodyHint', { min: MIN_BODY })}</p>
      </div>
      <ReviewImageUpload productId={productId} onChange={setImageKeys} />
      {error !== null ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? t('submitting') : t('submit')}
      </Button>
    </form>
  );
}
