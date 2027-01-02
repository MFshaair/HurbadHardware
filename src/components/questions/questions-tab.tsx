'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/lib/i18n/navigation';
import type { QuestionDTO } from '@/features/questions';
import { AskQuestionForm } from './ask-question-form';

export function QuestionsTab({
  productId,
  questions,
  isSignedIn,
}: {
  productId: string;
  questions: QuestionDTO[];
  isSignedIn: boolean;
}) {
  const t = useTranslations('questions');
  const format = useFormatter();
  return (
    <div className="space-y-6">
      {isSignedIn ? (
        <AskQuestionForm productId={productId} />
      ) : (
        <p className="rounded-lg border border-hairline bg-card p-4 text-sm text-ink-2 dark:border-hairline-dark dark:text-on-dark-2">
          {t.rich('signInToAsk', {
            link: (chunks) => (
              <Link href="/sign-in" className="text-primary-deep underline dark:text-primary">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}
      {questions.length === 0 ? (
        <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('none')}</p>
      ) : (
        <ul className="divide-y divide-hairline dark:divide-hairline-dark">
          {questions.map((q) => (
            <li key={q.id} className="py-5">
              <p className="font-medium">{q.body}</p>
              <p className="text-xs text-ink-3 dark:text-on-dark-3">
                {[
                  q.authorName,
                  format.dateTime(new Date(q.createdAt), { dateStyle: 'medium', timeZone: 'Africa/Nairobi' }),
                ].join(' · ')}
              </p>
              {q.answers.map((a) => (
                <div key={a.id} className="mt-3 rounded-md bg-soft p-3 dark:bg-night-3">
                  <p className="text-xs font-semibold text-ink-2 dark:text-on-dark-2">{t('answeredBy')}</p>
                  <p className="mt-1 text-sm">{a.body}</p>
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
