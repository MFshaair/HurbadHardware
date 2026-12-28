'use client';

import { useState, useTransition, type SyntheticEvent } from 'react';
import { useTranslations } from 'next-intl';
import { askQuestion } from '@/features/questions/actions';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const MIN_BODY = 10;

export function AskQuestionForm({ productId }: { productId: string }) {
  const t = useTranslations('questions');
  const tErrors = useTranslations('errors');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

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

  function onSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await askQuestion({ productId, body });
      if (res.ok) {
        setDone(true);
        setBody('');
      } else {
        setError(tErrors(res.error.code));
      }
    });
  }

  return (
    <form
      className="space-y-3 rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark"
      noValidate
      onSubmit={onSubmit}
    >
      <Label htmlFor="question-body">{t('askLabel')}</Label>
      <Textarea
        id="question-body"
        rows={3}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
        }}
        minLength={MIN_BODY}
        maxLength={500}
        required
      />
      {error !== null ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending || body.trim().length < MIN_BODY}>
        {pending ? t('sending') : t('ask')}
      </Button>
    </form>
  );
}
